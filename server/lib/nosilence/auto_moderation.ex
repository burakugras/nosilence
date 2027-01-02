# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.AutoModeration do
  @moduledoc """
  Automatic moderation (ADR 0053, part 2): slow mode and the word filter.

  Slow mode is the seconds a member waits between messages in a channel (in
  the channel itself, and in each of its threads). The server keeps to it by
  time alone; moderators and the owner are not held to it.

  The word filter is the community's list of words, sealed with its key by a
  moderator's app. The server stores and hands it out but cannot read it: the
  members' apps apply it. The sender's app keeps back a message that has a
  listed word; the others' apps hide one that comes through anyway (an old or
  changed app) and report it (`Nosilence.Reports`, category `word_filter`).
  """

  import Ecto.Query

  alias Nosilence.{Communities, Events, GroupKeys, Moderation, Repo}
  alias Nosilence.Accounts.User
  alias Nosilence.Communities.{Channel, Community, Membership}

  defmodule Pace do
    @moduledoc false
    use Ecto.Schema

    @primary_key false
    @foreign_key_type :binary_id
    schema "slow_mode_paces" do
      field :user_id, :binary_id, primary_key: true
      # The channel, or the thread's first message.
      field :place, :binary_id, primary_key: true
      field :channel_id, :binary_id
      field :at, :utc_datetime_usec
    end
  end

  @paces [0, 5, 10, 30, 60, 300, 900, 3600]
  # A sealed list: some hundreds of words.
  @max_filter 16_384

  @doc "The slow mode choices, in seconds (0: off)."
  def paces, do: @paces

  @doc """
  Sets a channel's slow mode, in seconds (one of `paces/0`). Moderators and
  the owner; it goes to the moderation log.
  """
  def set_slow_mode(%User{} = user, channel_id, seconds) do
    with {:ok, channel, membership} <-
           Communities.authorize_channel(user, channel_id, :auto_moderate),
         :ok <- pace(seconds) do
      channel =
        if channel.slow_mode == seconds do
          channel
        else
          updated = channel |> Ecto.Changeset.change(slow_mode: seconds) |> Repo.update!()

          Moderation.record(membership.community_id, user, nil, "slow_mode", nil, %{
            "channel" => channel.name,
            "seconds" => seconds
          })

          Events.broadcast(channel.community_id, "channels_changed", %{})
          updated
        end

      {:ok, channel}
    end
  end

  defp pace(seconds) when seconds in @paces, do: :ok
  defp pace(_), do: {:error, {:invalid, "seconds"}}

  @doc """
  `:ok` if the member may write in the channel (or `thread`, its root
  message) now, else `{:error, :slow_mode, ms}` with the time left.
  """
  def check_pace(%Channel{slow_mode: seconds}, _membership, _thread)
      when seconds in [0, nil],
      do: :ok

  def check_pace(%Channel{}, %Membership{role: role}, _thread) when role in ~w(owner moderator),
    do: :ok

  def check_pace(%Channel{} = channel, %Membership{user_id: user_id}, thread) do
    place = place(channel, thread)

    case Repo.one(
           from p in Pace, where: p.user_id == ^user_id and p.place == ^place, select: p.at
         ) do
      nil ->
        :ok

      last ->
        left =
          DateTime.diff(
            DateTime.add(last, channel.slow_mode, :second),
            DateTime.utc_now(),
            :millisecond
          )

        if left > 0, do: {:error, :slow_mode, left}, else: :ok
    end
  end

  @doc """
  Takes the member's turn to write, just before the message is saved: `:ok`,
  or the same answer as `check_pace/3`. One statement looks and notes the
  time, so of many sent at once one goes. The note stays when the message is
  deleted: taking it back does not give the turn back (ADR 0213).
  """
  def take_turn(%Channel{slow_mode: seconds}, _membership, _thread) when seconds in [0, nil],
    do: :ok

  def take_turn(%Channel{}, %Membership{role: role}, _thread) when role in ~w(owner moderator),
    do: :ok

  def take_turn(%Channel{} = channel, %Membership{user_id: user_id} = membership, thread) do
    now = DateTime.utc_now()
    over = DateTime.add(now, -channel.slow_mode, :second)
    row = %{user_id: user_id, place: place(channel, thread), channel_id: channel.id, at: now}

    {taken, _} =
      Repo.insert_all(Pace, [row],
        conflict_target: [:user_id, :place],
        on_conflict: from(p in Pace, where: p.at <= ^over, update: [set: [at: ^now]])
      )

    if taken == 1, do: :ok, else: check_pace(channel, membership, thread)
  end

  # Each thread has its own pace, beside the channel's.
  defp place(channel, nil), do: channel.id
  defp place(_channel, %{id: root}), do: root

  @doc "Notes older than any slow mode go (Nosilence.Retention)."
  def delete_old_paces do
    before = DateTime.add(DateTime.utc_now(), -Enum.max(@paces), :second)
    {count, _} = Repo.delete_all(from p in Pace, where: p.at < ^before)
    count
  end

  @doc """
  Replaces the community's word filter with a sealed list (`"ciphertext"`,
  `"key_version"`, the current key), or removes it (`"ciphertext"` nil or
  empty). Moderators and the owner; it goes to the moderation log, and the
  members' apps hear of it.
  """
  def put_word_filter(%User{} = user, community_id, params) do
    with {:ok, membership} <- Communities.authorize(user, community_id, :auto_moderate),
         {:ok, content, version} <- filter_content(membership.community_id, params) do
      cid = membership.community_id

      Repo.update_all(from(c in Community, where: c.id == ^cid),
        set: [word_filter: content, word_filter_version: version]
      )

      Moderation.record(cid, user, nil, "word_filter", nil, %{"on" => not is_nil(content)})
      filter = filter_json(content, version)
      Events.broadcast(cid, "word_filter_changed", %{community_id: cid, word_filter: filter})
      {:ok, filter}
    end
  end

  defp filter_content(_cid, %{"ciphertext" => c}) when c in [nil, ""], do: {:ok, nil, nil}

  defp filter_content(cid, %{"ciphertext" => c} = params)
       when is_binary(c) and byte_size(c) <= @max_filter do
    case GroupKeys.sealed({:community, cid}, c, Map.delete(params, "search_tokens")) do
      {:ok, sealed} -> {:ok, sealed.content, sealed.key_version}
      error -> error
    end
  end

  defp filter_content(_cid, _params), do: {:error, {:invalid, "ciphertext"}}

  @doc "A community's sealed word filter as its members' apps get it, or nil."
  def filter_json(nil, _version), do: nil
  def filter_json(content, version), do: %{ciphertext: content, key_version: version}
end
