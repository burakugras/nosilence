# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Inbox do
  @moduledoc """
  The inbox (ADR 0049): across the user's communities, the messages of the
  last 30 days that name them, that answer one of their messages, or that
  call everyone/here where the user has not silenced the channel (in a
  thread, only for its followers). Not from people the user blocked, nor
  their own. Newest first, 25 at a time.

  Each item is the sealed message (the app opens it, ADR 0030) with where it
  is, why it is there (`mention`, `reply` or `everyone`) and whether the user
  has read it in its channel or thread. The badge counts what came since the
  user last looked (`inbox_seen_at`), up to 99.
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.Communities.{Channel, Community, Membership}
  alias Nosilence.Messaging.{Message, ReadState}
  alias Nosilence.NotificationSettings.Setting
  alias Nosilence.{Events, Messaging, Repo, Social, Threads}

  @days 30
  @page 25
  @count_cap 99
  @kinds ~w(all mentions replies)

  def page_size, do: @page

  @doc """
  A page of the inbox: `params` may have `kind` (`all`, `mentions` or
  `replies`), `unread` (`"true"` for unread only) and `before` (a message id,
  for the next page). `{:ok, %{items: [...], next: id | nil}}`.
  """
  def list(%User{} = user, params \\ %{}) do
    kind = params["kind"] || "all"

    with :ok <- valid_kind(kind),
         {:ok, query} <- before(items(user, kind), params["before"]) do
      query = if params["unread"] in [true, "true"], do: unread_only(query), else: query
      rows = Repo.all(limit(query, ^(@page + 1)))
      page = Enum.take(rows, @page)
      next = if length(rows) > @page, do: elem(List.last(page), 0).id
      {:ok, %{items: shown(user, page), next: next}}
    end
  end

  @doc "How many items came since the user last looked, up to 99."
  def new_count(%User{id: user_id} = user) do
    seen = Repo.one(from u in User, where: u.id == ^user_id, select: u.inbox_seen_at)
    query = items(user, "all")
    query = if seen, do: where(query, [m], m.inserted_at > ^seen), else: query

    from(
      q in subquery(
        query
        |> exclude(:preload)
        |> exclude(:select)
        |> select([m], m.id)
        |> limit(@count_cap)
      )
    )
    |> Repo.aggregate(:count)
  end

  @doc "The user looked at their inbox now; their other devices clear the badge."
  def mark_seen(%User{id: user_id}) do
    now = DateTime.utc_now()
    Repo.update_all(from(u in User, where: u.id == ^user_id), set: [inbox_seen_at: now])
    Events.to_user(user_id, "inbox_seen", %{})
    :ok
  end

  @doc """
  Whether a new channel message belongs in the user's inbox, from what the
  gateway already knows: the message as broadcast, the channel's level for
  the user, and whether they follow its thread.
  """
  def concerns?(user_id, message, level, following?) do
    named = user_id in (message[:mentions] || [])
    reply = match?(%{author: %{id: ^user_id}}, message[:reply_to])

    everyone =
      message[:mention] in ["everyone", "here"] and level != "none" and
        (is_nil(message[:thread_id]) or following?)

    named or reply or everyone
  end

  defp valid_kind(kind) when kind in @kinds, do: :ok
  defp valid_kind(_), do: {:error, {:invalid, "kind"}}

  # The query of every item, newest first.
  defp items(%User{id: user_id} = user, kind) do
    since = DateTime.add(DateTime.utc_now(), -@days * 86_400, :second)
    blocked = Social.blocked_ids(user_id)
    silenced = silenced_channels(user)

    named = dynamic([m], fragment("? = ANY(?)", type(^user_id, :binary_id), m.mentions))
    reply = dynamic([original: o], o.author_id == ^user_id)

    everyone =
      dynamic(
        [m, follow: f],
        not is_nil(m.mention_scope) and m.channel_id not in ^silenced and
          (is_nil(m.thread_id) or f.following == true)
      )

    wanted =
      case kind do
        # A reply names whom it answers: that one is a reply, not a mention.
        "mentions" ->
          dynamic(
            [original: o],
            (^named and (is_nil(o.author_id) or o.author_id != ^user_id)) or ^everyone
          )

        "replies" ->
          reply

        "all" ->
          dynamic(^named or ^everyone or ^reply)
      end

    from m in Message,
      join: ch in Channel,
      as: :channel,
      on: ch.id == m.channel_id,
      join: mem in Membership,
      on: mem.community_id == ch.community_id and mem.user_id == ^user_id,
      left_join: o in Message,
      as: :original,
      on: o.id == m.reply_to_id,
      left_join: r in ReadState,
      as: :read,
      on: r.channel_id == m.channel_id and r.user_id == ^user_id,
      left_join: f in Threads.Follow,
      as: :follow,
      on: f.thread_id == m.thread_id and f.user_id == ^user_id,
      where:
        is_nil(m.deleted_at) and not is_nil(m.author_id) and m.author_id != ^user_id and
          m.author_id not in ^blocked and m.inserted_at >= ^since,
      where: ^wanted,
      order_by: [desc: m.inserted_at, desc: m.id],
      preload: :author,
      select: {m, ch, o.author_id, r.last_read_seq, f.last_read_seq}
  end

  defp unread_only(query) do
    where(
      query,
      [m, read: r, follow: f],
      (is_nil(m.thread_id) and (is_nil(r.last_read_seq) or m.seq > r.last_read_seq)) or
        (not is_nil(m.thread_id) and m.seq > coalesce(f.last_read_seq, 0))
    )
  end

  defp before(query, nil), do: {:ok, query}

  defp before(query, id) do
    with {:ok, id} <- Ecto.UUID.cast(id),
         %Message{inserted_at: at} <- Repo.get(Message, id) do
      {:ok, where(query, [m], m.inserted_at < ^at or (m.inserted_at == ^at and m.id < ^id))}
    else
      _ -> {:error, {:invalid, "before"}}
    end
  end

  # Channels where the user's level is "nothing" now: set on the channel, or
  # on its community without a channel setting of its own.
  defp silenced_channels(%User{id: user_id}) do
    now = DateTime.utc_now()

    settings =
      Repo.all(
        from s in Setting,
          where: s.user_id == ^user_id and (is_nil(s.until) or s.until > ^now),
          select: {s.target_type, s.target_id, s.level}
      )

    channel_levels = for {"channel", id, level} <- settings, into: %{}, do: {id, level}
    quiet_communities = for {"community", id, "none"} <- settings, do: id

    from_communities =
      if quiet_communities == [],
        do: [],
        else:
          Repo.all(
            from ch in Channel, where: ch.community_id in ^quiet_communities, select: ch.id
          )

    (for({id, "none"} <- channel_levels, do: id) ++
       Enum.reject(from_communities, &Map.has_key?(channel_levels, &1)))
    |> Enum.uniq()
  end

  defp shown(%User{id: user_id}, rows) do
    community_ids = rows |> Enum.map(fn {_, ch, _, _, _} -> ch.community_id end) |> Enum.uniq()

    names =
      Map.new(
        Repo.all(from c in Community, where: c.id in ^community_ids, select: {c.id, c.name})
      )

    messages = Messaging.with_reply_previews(Enum.map(rows, &elem(&1, 0)), Message)

    Enum.zip_with(rows, messages, fn {_, ch, original_author, read_seq, thread_seq}, m ->
      unread =
        if m.thread_id,
          do: m.seq > (thread_seq || 0),
          else: is_nil(read_seq) or m.seq > read_seq

      %{
        kind: kind_of(user_id, m, original_author),
        community_id: ch.community_id,
        community_name: names[ch.community_id],
        channel_name: ch.name,
        channel_kind: ch.kind,
        unread: unread,
        message: Messaging.to_payload(m)
      }
    end)
  end

  defp kind_of(user_id, m, original_author) do
    cond do
      original_author == user_id -> "reply"
      user_id in m.mentions -> "mention"
      true -> "everyone"
    end
  end
end
