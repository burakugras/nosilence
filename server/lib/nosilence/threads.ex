# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Threads do
  @moduledoc """
  Threads (ADR 0040): replies that hang from a channel message and stay out of
  the channel's own flow. They are ordinary channel messages with `thread_id`
  set, so encryption, reactions, polls and files work as anywhere else.

  Who follows a thread (its first message's author, everyone who writes in it,
  everyone named in it) gets its unread count and notifications; others only
  see how many replies it has. Each follower keeps a read position. Access is
  checked by the caller (`Nosilence.Messaging`).
  """

  import Ecto.Query

  alias Nosilence.Messaging.Message
  alias Nosilence.Repo

  defmodule Follow do
    @moduledoc false
    use Ecto.Schema
    @primary_key false
    @foreign_key_type :binary_id
    schema "thread_follows" do
      field :user_id, :binary_id, primary_key: true
      field :thread_id, :binary_id, primary_key: true
      field :following, :boolean, default: true
      field :last_read_seq, :integer, default: 0
      timestamps(type: :utc_datetime_usec, inserted_at: false)
    end
  end

  @max_listed 50

  @doc """
  After `reply` in the thread of `root`: its author follows and has read it;
  the root's author and the people it names start following (unless they
  stopped before), with only this reply unread.
  """
  def replied(root, reply, named) do
    now = DateTime.utc_now()

    Repo.insert_all(
      Follow,
      [row(reply.author_id, root.id, true, reply.seq, now)],
      conflict_target: [:user_id, :thread_id],
      on_conflict: [set: [following: true, last_read_seq: reply.seq, updated_at: now]]
    )

    others =
      [root.author_id | named]
      |> Enum.reject(&(is_nil(&1) or &1 == reply.author_id))
      |> Enum.uniq()
      |> Enum.map(&row(&1, root.id, true, reply.seq - 1, now))

    if others != [],
      do:
        Repo.insert_all(Follow, others,
          conflict_target: [:user_id, :thread_id],
          on_conflict: :nothing
        )

    :ok
  end

  defp row(user_id, thread_id, following, seq, now),
    do: %{
      user_id: user_id,
      thread_id: thread_id,
      following: following,
      last_read_seq: seq,
      updated_at: now
    }

  @doc """
  Follows (`true`) or stops following a thread. Following from now on: the
  replies written before do not count as unread, those written while the user
  did not follow it included.
  """
  def set_following(user_id, root, following?) do
    now = DateTime.utc_now()
    latest = latest_seq(root.id)

    Repo.insert_all(
      Follow,
      [row(user_id, root.id, following?, latest, now)],
      conflict_target: [:user_id, :thread_id],
      on_conflict:
        from(f in Follow,
          update: [
            set: [
              following: ^following?,
              updated_at: ^now,
              last_read_seq:
                fragment(
                  "CASE WHEN ? AND NOT ? THEN GREATEST(?, ?) ELSE ? END",
                  ^following?,
                  f.following,
                  f.last_read_seq,
                  type(^latest, :integer),
                  f.last_read_seq
                )
            ]
          ]
        )
    )

    :ok
  end

  @doc "Whether the user follows the thread of `root_id`."
  def following?(user_id, root_id),
    do:
      Repo.exists?(
        from f in Follow,
          where: f.user_id == ^user_id and f.thread_id == ^root_id and f.following
      )

  @doc """
  Moves the user's read position in a thread forward to `seq` (never back).
  Only for those who follow it or were named in it: others have no position.
  Whether it moved.
  """
  def mark_read(user_id, root_id, seq) do
    {moved, _} =
      from(f in Follow,
        where: f.user_id == ^user_id and f.thread_id == ^root_id and f.last_read_seq < ^seq
      )
      |> Repo.update_all(set: [last_read_seq: seq, updated_at: DateTime.utc_now()])

    moved > 0
  end

  @doc """
  Where the user stopped reading a thread, as a channel's read position: a
  follower's own; for anyone else, everything so far counts as read.
  """
  def read_position(user_id, root_id) do
    seq =
      Repo.one(
        from f in Follow,
          where: f.user_id == ^user_id and f.thread_id == ^root_id and f.following,
          select: f.last_read_seq
      ) || latest_seq(root_id)

    %{message_id: nil, seq: seq}
  end

  defp latest_seq(root_id),
    do: Repo.one(from m in Message, where: m.thread_id == ^root_id, select: max(m.seq)) || 0

  @doc """
  For the messages `roots` that have a thread: `%{root_id => %{replies,
  last_at, following, unread}}` as the user sees them.
  """
  def summaries(_user_id, []), do: %{}

  def summaries(user_id, root_ids) do
    counts =
      Repo.all(
        from m in Message,
          where: m.thread_id in ^root_ids,
          group_by: m.thread_id,
          select: {m.thread_id, count(m.id), max(m.inserted_at)}
      )

    ids = Enum.map(counts, &elem(&1, 0))
    {following, unread} = viewer(user_id, ids)

    Map.new(counts, fn {id, replies, last_at} ->
      {id,
       %{
         replies: replies,
         last_at: last_at,
         following: MapSet.member?(following, id),
         unread: Map.get(unread, id, 0)
       }}
    end)
  end

  # Which of the threads `ids` the user follows, and their unread counts.
  defp viewer(nil, _ids), do: {MapSet.new(), %{}}

  defp viewer(user_id, ids) do
    following =
      Repo.all(
        from f in Follow,
          where: f.user_id == ^user_id and f.thread_id in ^ids and f.following,
          select: f.thread_id
      )
      |> MapSet.new()

    unread =
      from(m in unread_query(user_id), where: m.thread_id in ^ids)
      |> group_by([m], m.thread_id)
      |> select([m], {m.thread_id, count(m.id)})
      |> Repo.all()
      |> Map.new()

    {following, unread}
  end

  @doc "How many followed threads of a channel have unread replies."
  def unread_threads(user_id, channel_id) do
    Repo.one(
      from m in unread_query(user_id),
        where: m.channel_id == ^channel_id,
        select: count(m.thread_id, :distinct)
    )
  end

  # Replies from others (not blocked) after the user's position in threads
  # they follow.
  defp unread_query(user_id) do
    blocked = Nosilence.Social.blocked_ids(user_id)

    from m in Message,
      join: f in Follow,
      on: f.thread_id == m.thread_id and f.user_id == ^user_id and f.following,
      where:
        m.seq > f.last_read_seq and not is_nil(m.author_id) and m.author_id != ^user_id and
          m.author_id not in ^blocked
  end

  @doc """
  The threads of a channel, the latest reply first (at most #{@max_listed}):
  their first messages, with their authors.
  """
  def roots(channel_id) do
    latest =
      from m in Message,
        where: m.channel_id == ^channel_id and not is_nil(m.thread_id),
        group_by: m.thread_id,
        select: %{id: m.thread_id, last: max(m.seq)}

    Repo.all(
      from r in Message,
        join: l in subquery(latest),
        on: l.id == r.id,
        order_by: [desc: l.last],
        limit: @max_listed,
        preload: :author
    )
  end

  @doc "Thread read positions, for the user's data export."
  def follows_of(user_id) do
    Repo.all(
      from f in Follow,
        where: f.user_id == ^user_id,
        select: %{thread: f.thread_id, following: f.following, updated_at: f.updated_at}
    )
  end
end
