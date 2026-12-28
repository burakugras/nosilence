# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Gateway.Ready do
  @moduledoc """
  "I'm here" (ADR 0178): a member says they would talk before entering a voice
  room. It lives in the community's presence only, as the time it ends by
  itself (`ready_until`), and is gone with the connection; nothing is stored or
  logged. Someone in a room can call those who wait over: an invitation on
  each one's own topic, which they accept or not.
  """
  alias Nosilence.Accounts.User
  alias Nosilence.{Communities, Events, Repo, Social}
  alias Nosilence.Communities.{Channel, Community}
  alias NosilenceWeb.Gateway.Presence

  @default_minutes 60

  @doc """
  When it ends: `asked` (after a reconnect, the time it already had), never
  later than the configured time from now. Nil when `asked` is over.
  """
  def until(asked \\ nil, now \\ DateTime.utc_now()) do
    now = DateTime.truncate(now, :millisecond)
    latest = DateTime.add(now, minutes(), :minute)

    with asked when is_binary(asked) <- asked,
         {:ok, at, _} <- DateTime.from_iso8601(asked) do
      at = DateTime.truncate(at, :millisecond)

      cond do
        DateTime.compare(at, now) != :gt -> nil
        DateTime.compare(at, latest) == :gt -> latest
        true -> at
      end
    else
      _ -> latest
    end
  end

  @doc """
  Invites everyone who waits in the community to the caller's room: at most as
  many as the room has seats, those who wait longest first. People blocked
  either way are left out, and the caller is not told.
  """
  def call_over(%User{} = caller, name, community_id, channel_id) do
    present = Presence.list(Events.community_topic(community_id))
    channel = Repo.get(Channel, channel_id)
    community = Repo.get(Community, community_id)

    if channel && community do
      present
      |> waiting()
      |> Stream.reject(&(&1 == caller.id or Social.blocked_between?(caller.id, &1)))
      |> Stream.filter(&may_join?(&1, channel_id))
      |> Enum.take(max((channel.capacity || 0) - in_room(present, channel_id), 0))
      |> Enum.each(
        &Events.to_user(&1, "voice_invite", %{
          community_id: community_id,
          community_name: community.name,
          channel_id: channel_id,
          channel_name: channel.name,
          from: %{id: caller.id, display_name: name}
        })
      )
    end

    :ok
  end

  # Ids of those who wait, longest first (every wait has the same length).
  defp waiting(present) do
    present
    |> Enum.flat_map(fn {id, %{metas: metas}} ->
      until = Enum.find_value(metas, & &1[:ready_until])
      # In voice on another device: they are talking already.
      if until && !Enum.any?(metas, & &1[:voice_channel_id]), do: [{until, id}], else: []
    end)
    |> Enum.sort()
    |> Enum.map(&elem(&1, 1))
  end

  defp in_room(present, channel_id),
    do:
      Enum.count(present, fn {_, %{metas: metas}} ->
        Enum.any?(metas, &(&1[:voice_channel_id] == channel_id))
      end)

  # A timeout may have come since they said they were here.
  defp may_join?(user_id, channel_id) do
    case Repo.get(User, user_id) do
      nil -> false
      user -> match?({:ok, _, _}, Communities.authorize_channel(user, channel_id, :join_voice))
    end
  end

  defp minutes, do: Application.get_env(:nosilence, __MODULE__, [])[:minutes] || @default_minutes
end
