# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Inbox do
  @moduledoc """
  The inbox (ADR 0049): the messages of the last 30 days that name the user,
  that answer one of their messages, or that call everyone/here where the
  user has not silenced the channel (in a thread, only for its followers).
  From the user's communities and, unless they turned it off, their group
  chats (direct conversations stay out). Not from people the user blocked,
  nor their own. Newest first, 25 at a time. Calls in any of the user's
  conversations that they were not in come too, as missed calls (`call`,
  ADR 0112), whatever the group chats setting. The user's own group posts
  (ADR 0118) come once someone joined them (`group`): who joined, how many
  of how many; the badge counts posts joined since the user last looked.
  The user's reminders (ADR 0120) come once due (`reminder`), placed by when
  they fired, in any conversation of theirs, direct ones too.

  Each item is the sealed message (the app opens it, ADR 0030) with where it
  is (`place`: `channel`, `group` or `direct`), why it is there (`mention`,
  `reply`, `everyone` or `call`) and whether the user has read it there. The badge counts what
  came since the user last looked (`inbox_seen_at`), up to 99.
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.Communities.{Channel, Community, Membership}
  alias Nosilence.Messaging.{Message, ReadState}
  alias Nosilence.NotificationSettings.Setting
  alias Nosilence.Social.{Block, Conversation, ConversationMember, ConversationMessage}
  alias Nosilence.{Events, Messaging, PageMark, Reminders, Repo, Social, Threads}

  @days 30
  @page 25
  @count_cap 99
  @kinds ~w(all mentions replies calls groups reminders)

  def page_size, do: @page

  @doc """
  A page of the inbox: `params` may have `kind` (`all`, `mentions`,
  `replies` or `calls`), `unread` (`"true"` for unread only) and `before` (the `next` of
  the page before). `{:ok, %{items: [...], next: mark | nil, group_chats: bool}}`.
  """
  def list(%User{id: user_id} = user, params \\ %{}) do
    kind = params["kind"] || "all"
    unread? = params["unread"] in [true, "true"]

    with :ok <- valid_kind(kind),
         {:ok, cursor} <- cursor(params["before"]) do
      %{groups: groups?, seen: seen} = state(user_id)
      take = &(&1 |> before(cursor) |> limit(^(@page + 1)) |> Repo.all())

      channels =
        if kind in ["calls", "groups", "reminders"],
          do: [],
          else:
            channel_items(user, kind)
            |> then(&if unread?, do: unread_channels(&1), else: &1)
            |> take.()
            |> Enum.map(&{:channel, &1})

      groups =
        if groups? and kind not in ["calls", "groups", "reminders"],
          do:
            group_items(user, kind)
            |> then(&if unread?, do: unread_groups(&1), else: &1)
            |> take.()
            |> Enum.map(&{:group, &1}),
          else: []

      calls =
        if kind in ["all", "calls"],
          do:
            call_items(user)
            |> then(&if unread?, do: unread_groups(&1), else: &1)
            |> take.()
            |> Enum.map(&{:call, &1}),
          else: []

      posts =
        if kind in ["all", "groups"] do
          only_new = &if(unread?, do: joined_since(&1, seen), else: &1)

          Enum.map(take.(only_new.(channel_posts(user))), &{:post_channel, &1}) ++
            Enum.map(take.(only_new.(group_posts(user))), &{:post_group, &1})
        else
          []
        end

      reminders =
        if kind in ["all", "reminders"] do
          fired = &(&1 |> fired_since(if(unread?, do: seen)) |> fired_before(cursor))
          take_r = &(&1 |> limit(^(@page + 1)) |> Repo.all() |> with_authors())

          Enum.map(take_r.(fired.(channel_reminders(user))), &{:reminder_channel, &1}) ++
            Enum.map(take_r.(fired.(conversation_reminders(user))), &{:reminder_conversation, &1})
        else
          []
        end

      rows =
        [channels, groups, calls, posts, reminders]
        |> Enum.concat()
        |> Enum.sort_by(&order/1, :desc)

      page = Enum.take(rows, @page)
      next = if length(rows) > @page, do: cursor_of(List.last(page))
      {:ok, %{items: shown(user, page, seen), next: next, group_chats: groups?}}
    end
  end

  @doc "How many items came since the user last looked, up to 99."
  def new_count(%User{id: user_id} = user) do
    %{seen: seen, groups: groups?} = state(user_id)
    count = &capped_count(&1, seen)
    channels = count.(channel_items(user, "all"))
    groups = if groups?, do: count.(group_items(user, "all")), else: 0
    posts = joined_count(channel_posts(user), seen) + joined_count(group_posts(user), seen)

    reminders =
      fired_count(channel_reminders(user), seen) + fired_count(conversation_reminders(user), seen)

    min(channels + groups + count.(call_items(user)) + posts + reminders, @count_cap)
  end

  @doc "The user looked at their inbox now; their other devices clear the badge."
  def mark_seen(%User{id: user_id}) do
    now = DateTime.utc_now()
    Repo.update_all(from(u in User, where: u.id == ^user_id), set: [inbox_seen_at: now])
    Events.to_user(user_id, "inbox_seen", %{})
    :ok
  end

  @doc """
  Whether group chats come in too. Their other devices count again
  (`inbox_changed`).
  """
  def set_group_chats(%User{id: user_id}, on) when is_boolean(on) do
    Repo.update_all(from(u in User, where: u.id == ^user_id), set: [inbox_group_chats: on])
    Events.to_user(user_id, "inbox_changed", %{})
    :ok
  end

  def set_group_chats(_user, _on), do: {:error, {:invalid, "group_chats"}}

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

  @doc """
  A new message in a group chat: tells the members it names or answers (a
  reply names whom it answers) for their badge, unless they turned group
  chats off or blocked the author.
  """
  def group_message_sent(%Conversation{kind: "group"}, %ConversationMessage{} = m) do
    ids = Enum.reject(m.mentions, &(&1 == m.author_id))

    if ids != [] do
      Repo.all(
        from u in User,
          as: :user,
          where: u.id in ^ids and u.inbox_group_chats,
          where:
            not exists(
              from b in Block,
                where: b.blocker_id == parent_as(:user).id and b.blocked_id == ^m.author_id
            ),
          select: u.id
      )
      |> Enum.each(&Events.to_user(&1, "inbox_new", %{message_id: m.id}))
    end

    :ok
  end

  def group_message_sent(_conversation, _message), do: :ok

  @doc """
  A call's line was written (ADR 0112): the members who were not in it, did
  not decline it (ADR 0130) and did not block whoever called, have a missed
  call; their badge grows.
  """
  def call_recorded(%ConversationMessage{call: %{} = call} = m) do
    joined = Map.get(call, "joined_ids", []) ++ Map.get(call, "declined_ids", [])

    Repo.all(
      from cm in ConversationMember,
        as: :member,
        where:
          cm.conversation_id == ^m.conversation_id and cm.user_id != ^m.author_id and
            cm.user_id not in ^joined,
        where:
          not exists(
            from b in Block,
              where: b.blocker_id == parent_as(:member).user_id and b.blocked_id == ^m.author_id
          ),
        select: cm.user_id
    )
    |> Enum.each(&Events.to_user(&1, "inbox_new", %{message_id: m.id}))

    :ok
  end

  @doc """
  Someone joined a group post (ADR 0118): its author's badge grows, unless
  they blocked whoever joined.
  """
  def group_joined(%{poll: poll, author_id: author} = m, joiner_id)
      when is_binary(author) and author != joiner_id do
    blocked? =
      Repo.exists?(from b in Block, where: b.blocker_id == ^author and b.blocked_id == ^joiner_id)

    if Nosilence.Polls.group?(poll) and not blocked?,
      do: Events.to_user(author, "inbox_new", %{message_id: m.id})

    :ok
  end

  def group_joined(_message, _joiner_id), do: :ok

  defp valid_kind(kind) when kind in @kinds, do: :ok
  defp valid_kind(_), do: {:error, {:invalid, "kind"}}

  defp state(user_id),
    do:
      Repo.one(
        from u in User,
          where: u.id == ^user_id,
          select: %{seen: u.inbox_seen_at, groups: u.inbox_group_chats}
      )

  defp capped_count(query, seen) do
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

  # What the item is, whatever kind of message it is.
  defp wanted(user_id, kind, everyone) do
    named = dynamic([m], fragment("? = ANY(?)", type(^user_id, :binary_id), m.mentions))
    reply = dynamic([original: o], o.author_id == ^user_id)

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
  end

  defp since, do: DateTime.add(DateTime.utc_now(), -@days * 86_400, :second)

  # The channel messages of every item, newest first.
  defp channel_items(%User{id: user_id} = user, kind) do
    blocked = Social.blocked_ids(user_id)
    silenced = silenced_channels(user)

    everyone =
      dynamic(
        [m, follow: f, mine: mine],
        # It called those who were here (ADR 0214).
        not is_nil(m.mention_scope) and m.inserted_at >= mine.inserted_at and
          m.channel_id not in ^silenced and (is_nil(m.thread_id) or f.following == true)
      )

    from m in Message,
      join: ch in Channel,
      as: :channel,
      on: ch.id == m.channel_id,
      join: mem in Membership,
      as: :mine,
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
          m.author_id not in ^blocked and m.inserted_at >= ^since(),
      where: ^wanted(user_id, kind, everyone),
      order_by: [desc: m.inserted_at, desc: m.id],
      preload: :author,
      select: {m, ch, o.author_id, r.last_read_seq, f.last_read_seq}
  end

  # The group chat messages of every item, newest first: no everyone/here
  # there.
  defp group_items(%User{id: user_id}, kind) do
    blocked = Social.blocked_ids(user_id)

    from m in ConversationMessage,
      join: c in Conversation,
      on: c.id == m.conversation_id and c.kind == "group",
      join: cm in ConversationMember,
      as: :member,
      on: cm.conversation_id == c.id and cm.user_id == ^user_id,
      left_join: o in ConversationMessage,
      as: :original,
      on: o.id == m.reply_to_id,
      where:
        not is_nil(m.author_id) and m.author_id != ^user_id and m.author_id not in ^blocked and
          m.inserted_at >= ^since(),
      where: ^wanted(user_id, kind, dynamic(false)),
      order_by: [desc: m.inserted_at, desc: m.id],
      preload: :author,
      select: {m, c, o.author_id, cm.last_read_seq}
  end

  # The calls the user was not in, in any of their conversations, newest
  # first. Lines from before ADR 0112 have no `joined_ids`: missed ones only.
  # A call the user declined is not missed (ADR 0130), nor one from before they
  # were in the group (ADR 0214).
  defp call_items(%User{id: user_id}) do
    blocked = Social.blocked_ids(user_id)

    from m in ConversationMessage,
      join: c in Conversation,
      on: c.id == m.conversation_id,
      join: cm in ConversationMember,
      as: :member,
      on: cm.conversation_id == c.id and cm.user_id == ^user_id,
      where:
        m.encryption == "call" and not is_nil(m.author_id) and m.author_id != ^user_id and
          m.author_id not in ^blocked and m.inserted_at >= ^since() and
          m.inserted_at >= cm.inserted_at,
      where:
        not fragment(
          "coalesce((?->'joined_ids') @> to_jsonb(?::text), not (?->>'missed')::boolean)",
          m.call,
          ^user_id,
          m.call
        ),
      where:
        not fragment(
          "coalesce((?->'declined_ids') @> to_jsonb(?::text), false)",
          m.call,
          ^user_id
        ),
      order_by: [desc: m.inserted_at, desc: m.id],
      preload: :author,
      select: {m, c, nil, cm.last_read_seq}
  end

  # The user's group posts that someone joined, newest first, with when
  # someone last joined.
  defp channel_posts(%User{id: user_id}) do
    from m in Message,
      join: ch in Channel,
      on: ch.id == m.channel_id,
      join: mem in Membership,
      on: mem.community_id == ch.community_id and mem.user_id == ^user_id,
      join: j in subquery(last_joins(Nosilence.Polls.ChannelVote, user_id)),
      as: :joins,
      on: j.message_id == m.id,
      where:
        m.author_id == ^user_id and is_nil(m.deleted_at) and
          fragment("?->>'kind' = 'lfg'", m.poll) and m.inserted_at >= ^since(),
      order_by: [desc: m.inserted_at, desc: m.id],
      preload: :author,
      select: {m, ch, j.last}
  end

  defp group_posts(%User{id: user_id}) do
    from m in ConversationMessage,
      join: c in Conversation,
      on: c.id == m.conversation_id and c.kind == "group",
      join: cm in ConversationMember,
      on: cm.conversation_id == c.id and cm.user_id == ^user_id,
      join: j in subquery(last_joins(Nosilence.Polls.ConversationVote, user_id)),
      as: :joins,
      on: j.message_id == m.id,
      where:
        m.author_id == ^user_id and fragment("?->>'kind' = 'lfg'", m.poll) and
          m.inserted_at >= ^since(),
      order_by: [desc: m.inserted_at, desc: m.id],
      preload: :author,
      select: {m, c, j.last}
  end

  # Not by people the user blocked: nobody is told of those (ADR 0214).
  defp last_joins(schema, user_id),
    do:
      from(v in schema,
        where: v.user_id not in ^Social.blocked_ids(user_id),
        group_by: v.message_id,
        select: %{message_id: v.message_id, last: max(v.inserted_at)}
      )

  defp joined_since(query, nil), do: query
  defp joined_since(query, seen), do: where(query, [joins: j], j.last > ^seen)

  defp joined_count(query, seen) do
    query
    |> joined_since(seen)
    |> exclude(:preload)
    |> exclude(:select)
    |> exclude(:order_by)
    |> select([m], m.id)
    |> limit(@count_cap)
    |> Repo.all()
    |> length()
  end

  # Who joined each of these posts, latest first.
  defp joiners(schema, ids) do
    Repo.all(
      from v in schema,
        join: u in User,
        on: u.id == v.user_id,
        where: v.message_id in ^ids,
        order_by: [desc: v.inserted_at],
        select:
          {v.message_id,
           %{id: u.id, display_name: u.display_name, avatar: u.avatar_version, look: u.look}}
    )
    |> Enum.group_by(&elem(&1, 0), &elem(&1, 1))
  end

  defp unread_channels(query) do
    where(
      query,
      [m, read: r, follow: f],
      (is_nil(m.thread_id) and (is_nil(r.last_read_seq) or m.seq > r.last_read_seq)) or
        (not is_nil(m.thread_id) and m.seq > coalesce(f.last_read_seq, 0))
    )
  end

  defp unread_groups(query),
    do: where(query, [m, member: cm], m.seq > coalesce(cm.last_read_seq, 0))

  # The next page starts below this place, from either kind.
  defp cursor(nil), do: {:ok, nil}

  defp cursor(mark),
    do: with(:error <- PageMark.read(mark), do: {:error, {:invalid, "before"}})

  defp before(query, nil), do: query

  defp before(query, {at, id}),
    do: where(query, [m], m.inserted_at < ^at or (m.inserted_at == ^at and m.id < ^id))

  defp message_of({_, row}), do: elem(row, 0)

  # A reminder is placed by when it fired, and pages on from its own id.
  defp order({place, {_, _, r}}) when place in [:reminder_channel, :reminder_conversation],
    do: {DateTime.to_unix(r.fired_at, :microsecond), r.id}

  defp order(row) do
    m = message_of(row)
    {DateTime.to_unix(m.inserted_at, :microsecond), m.id}
  end

  defp cursor_of({place, {_, _, r}}) when place in [:reminder_channel, :reminder_conversation],
    do: PageMark.new(r.fired_at, r.id)

  defp cursor_of(row) do
    m = message_of(row)
    PageMark.new(m.inserted_at, m.id)
  end

  @doc """
  The user's reminders not yet due (ADR 0120, 0152), as inbox items with
  `reminder.fired_at` nil, soonest first: on messages they can still read.
  """
  def upcoming(%User{} = user) do
    pending =
      &(&1 |> pending() |> limit(^Reminders.max_pending()) |> Repo.all() |> with_authors())

    rows =
      (Enum.map(pending.(channel_reminders(user, :any)), &{:reminder_channel, &1}) ++
         Enum.map(pending.(conversation_reminders(user, :any)), &{:reminder_conversation, &1}))
      |> Enum.sort_by(fn {_, {_, _, r}} ->
        {DateTime.to_unix(r.remind_at, :microsecond), r.id}
      end)

    shown(user, rows, nil)
  end

  defp pending(query),
    do:
      query
      |> where([reminder: r], is_nil(r.fired_at))
      |> exclude(:order_by)
      |> order_by([reminder: r], asc: r.remind_at, asc: r.id)

  defp fired(query),
    do: where(query, [reminder: r], not is_nil(r.fired_at) and r.fired_at >= ^since())

  # The user's reminders on messages they can still read (ADR 0120): by
  # default those fired in the last 30 days, newest fired first.
  defp channel_reminders(user, which \\ :fired)

  defp channel_reminders(user, :fired), do: user |> channel_reminders(:any) |> fired()

  defp channel_reminders(%User{id: user_id}, :any) do
    from r in Reminders.Entry,
      as: :reminder,
      join: m in Message,
      on: m.id == r.message_id,
      join: ch in Channel,
      on: ch.id == m.channel_id,
      join: mem in Membership,
      on: mem.community_id == ch.community_id and mem.user_id == ^user_id,
      where: r.user_id == ^user_id and is_nil(m.deleted_at),
      order_by: [desc: r.fired_at, desc: r.id],
      select: {m, ch, r}
  end

  defp conversation_reminders(user, which \\ :fired)

  defp conversation_reminders(user, :fired),
    do: user |> conversation_reminders(:any) |> fired()

  defp conversation_reminders(%User{id: user_id}, :any) do
    from r in Reminders.Entry,
      as: :reminder,
      join: m in ConversationMessage,
      on: m.id == r.conversation_message_id,
      join: c in Conversation,
      on: c.id == m.conversation_id,
      join: cm in ConversationMember,
      on: cm.conversation_id == c.id and cm.user_id == ^user_id,
      where: r.user_id == ^user_id,
      order_by: [desc: r.fired_at, desc: r.id],
      select: {m, c, r}
  end

  defp with_authors(rows) do
    messages = Repo.preload(Enum.map(rows, &elem(&1, 0)), :author)
    Enum.zip_with(rows, messages, fn {_, place, r}, m -> {m, place, r} end)
  end

  defp fired_since(query, nil), do: query
  defp fired_since(query, seen), do: where(query, [reminder: r], r.fired_at > ^seen)

  defp fired_before(query, nil), do: query

  defp fired_before(query, {at, id}),
    do:
      where(
        query,
        [reminder: r],
        r.fired_at < ^at or (r.fired_at == ^at and r.id < ^id)
      )

  defp fired_count(query, seen),
    do:
      query
      |> fired_since(seen)
      |> exclude(:order_by)
      |> exclude(:select)
      |> Repo.aggregate(:count)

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

  defp shown(%User{id: user_id}, rows, seen) do
    community_ids =
      Enum.uniq(
        for({:channel, {_, ch, _, _, _}} <- rows, do: ch.community_id) ++
          for(
            {place, {_, ch, _}} <- rows,
            place in [:post_channel, :reminder_channel],
            do: ch.community_id
          )
      )

    joins =
      Map.merge(
        joiners(
          Nosilence.Polls.ChannelVote,
          for({:post_channel, {m, _, _}} <- rows, do: m.id)
        ),
        joiners(
          Nosilence.Polls.ConversationVote,
          for({:post_group, {m, _, _}} <- rows, do: m.id)
        )
      )

    names =
      names_of(community_ids)
      |> Map.merge(%{seen: seen, joins: joins, blocked: Social.blocked_ids(user_id)})

    previews =
      [
        Messaging.with_reply_previews(
          for(
            {place, row} <- rows,
            place in [:channel, :post_channel, :reminder_channel],
            do: elem(row, 0)
          ),
          Message
        ),
        Messaging.with_reply_previews(
          for(
            {place, row} <- rows,
            place in [:group, :call, :post_group, :reminder_conversation],
            do: elem(row, 0)
          ),
          ConversationMessage
        )
      ]
      |> Enum.concat()
      |> Map.new(&{&1.id, &1})

    Enum.map(rows, fn row -> item(user_id, row, previews[message_of(row).id], names) end)
  end

  defp names_of(community_ids),
    do:
      Map.new(
        Repo.all(from c in Community, where: c.id in ^community_ids, select: {c.id, c.name})
      )

  defp item(_user_id, {:post_channel, {_, ch, last}}, m, names) do
    %{
      place: "channel",
      community_id: ch.community_id,
      community_name: names[ch.community_id],
      channel_name: ch.name,
      channel_kind: ch.kind
    }
    |> Map.merge(post(m, last, names))
    |> Map.put(:message, Messaging.to_payload(m))
  end

  defp item(_user_id, {:reminder_channel, {_, ch, r}}, m, names) do
    %{
      place: "channel",
      kind: "reminder",
      community_id: ch.community_id,
      community_name: names[ch.community_id],
      channel_name: ch.name,
      channel_kind: ch.kind,
      unread: reminder_new?(r, names.seen),
      reminder: %{at: r.remind_at, fired_at: r.fired_at},
      message: Messaging.to_payload(m)
    }
  end

  defp item(_user_id, {:reminder_conversation, {_, c, r}}, m, names) do
    %{
      place: if(c.kind == "group", do: "group", else: "direct"),
      kind: "reminder",
      conversation_id: c.id,
      conversation_name: c.name,
      unread: reminder_new?(r, names.seen),
      reminder: %{at: r.remind_at, fired_at: r.fired_at},
      message: Social.to_payload(m)
    }
  end

  defp item(_user_id, {:post_group, {_, c, last}}, m, names) do
    %{place: "group", conversation_id: c.id, conversation_name: c.name}
    |> Map.merge(post(m, last, names))
    |> Map.put(:message, Social.to_payload(m))
  end

  defp item(user_id, {:channel, {_, ch, original_author, read_seq, thread_seq}}, m, names) do
    unread =
      if m.thread_id,
        do: m.seq > (thread_seq || 0),
        else: is_nil(read_seq) or m.seq > read_seq

    %{
      place: "channel",
      kind: kind_of(user_id, m, original_author),
      community_id: ch.community_id,
      community_name: names[ch.community_id],
      channel_name: ch.name,
      channel_kind: ch.kind,
      unread: unread,
      message: Messaging.to_payload(m)
    }
  end

  defp item(user_id, {:group, {_, c, original_author, read_seq}}, m, _names) do
    %{
      place: "group",
      kind: kind_of(user_id, m, original_author),
      conversation_id: c.id,
      conversation_name: c.name,
      unread: m.seq > (read_seq || 0),
      message: Social.to_payload(m)
    }
  end

  defp item(_user_id, {:call, {_, c, _, read_seq}}, m, _names) do
    %{
      place: if(c.kind == "group", do: "group", else: "direct"),
      kind: "call",
      conversation_id: c.id,
      conversation_name: c.name,
      unread: m.seq > (read_seq || 0),
      message: Social.to_payload(m)
    }
  end

  # A group post's line: who joined (the last three), how many of how many,
  # new while someone joined since the user last looked.
  defp post(m, last, names) do
    people = Map.get(names.joins, m.id, [])

    %{
      kind: "group",
      unread: is_nil(names.seen) or DateTime.compare(last, names.seen) == :gt,
      group: %{
        joined: people |> Enum.reject(&(&1.id in names.blocked)) |> Enum.take(3),
        count: length(people) + 1,
        size: m.poll["size"]
      }
    }
  end

  defp reminder_new?(%{fired_at: nil}, _seen), do: false
  defp reminder_new?(r, seen), do: is_nil(seen) or DateTime.compare(r.fired_at, seen) == :gt

  defp kind_of(user_id, m, original_author) do
    cond do
      original_author == user_id -> "reply"
      user_id in m.mentions -> "mention"
      true -> "everyone"
    end
  end
end
