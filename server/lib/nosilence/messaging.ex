# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Messaging do
  @moduledoc """
  Messaging context: text messages in text channels.

  Access is checked through `Nosilence.Communities` on every call. Message
  content is never logged. New and deleted messages are announced to the
  community's members through `Nosilence.Events`.
  """

  import Ecto.Query
  import Ecto.Changeset

  alias Nosilence.Accounts.User
  alias Nosilence.Communities
  alias Nosilence.Communities.Policy
  alias Nosilence.Events
  alias Nosilence.Communities.Membership
  alias Nosilence.Messaging.{Message, ReadState}
  alias Nosilence.{Polls, Reactions, Repo, Threads}

  # Channel messages are sealed with a community key version (ADR 0030).
  @encryption "community"

  @doc """
  One page of a text channel's history, oldest first (see `history/4` for
  `opts`). Returns `%{messages: [...], has_more: boolean, has_newer: boolean,
  read: read}` where `read` is where the user stopped reading (or nil), and
  `threads_unread`, how many threads they follow have unread replies.

  With `opts["thread"]`, a message's id, the page is of its thread (ADR 0040)
  instead, with `root`, that message; the channel's own flow leaves threads'
  replies out.
  """
  def list_messages(%User{} = user, channel_id, opts \\ %{}) do
    with {:ok, channel, _} <- message_channel(user, channel_id, :view),
         {:ok, root} <- thread_root(channel.id, opts["thread"], user.id),
         {:ok, page} <- page_of(channel, root, Map.delete(opts, "thread")) do
      messages =
        page.messages
        |> with_reply_previews(Message)
        |> with_threads(user.id)
        |> with_webhook_avatars()

      shown = if root, do: [root | messages], else: messages

      extra =
        if root,
          do: %{root: root, read: Threads.read_position(user.id, root.id)},
          else: %{
            read: read_state(user, channel.id),
            threads_unread: Threads.unread_threads(user.id, channel.id)
          }

      {:ok,
       page
       |> Map.merge(%{
         messages: messages,
         read: nil,
         reactions: Reactions.summary(:channel, Enum.map(shown, & &1.id), user.id),
         poll_votes: Polls.summary(:channel, shown, user.id)
       })
       |> Map.merge(extra)}
    end
  end

  defp page_of(channel, nil, opts),
    do: history(Message, :channel_id, channel.id, opts, &where(&1, [m], is_nil(m.thread_id)))

  defp page_of(_channel, root, opts), do: history(Message, :thread_id, root.id, opts)

  # The message a thread hangs from: in the channel, not itself in a thread.
  defp thread_root(_channel_id, nil, _user_id), do: {:ok, nil}

  defp thread_root(channel_id, id, user_id) do
    with {:ok, id} <- cast_id(id),
         %Message{} = root <-
           Repo.one(
             from m in Message,
               where: m.id == ^id and m.channel_id == ^channel_id and is_nil(m.thread_id),
               preload: :author
           ) do
      [root] = with_threads(with_reply_previews([root], Message), user_id)
      {:ok, root}
    else
      _ -> {:error, {:invalid, "thread"}}
    end
  end

  defp cast_id(id) when is_binary(id), do: Ecto.UUID.cast(id)
  defp cast_id(_), do: :error

  # Sets each message's thread summary (`Threads.summaries/2`), as `user_id`
  # sees it (nil: no one's following or unread).
  defp with_threads(messages, user_id) do
    ids = for m <- messages, is_nil(m.thread_id), do: m.id
    found = Threads.summaries(user_id, ids)
    Enum.map(messages, &%{&1 | thread_summary: Map.get(found, &1.id)})
  end

  @doc """
  A page of the messages of a channel or conversation (`schema`, with `field`
  = `value`), oldest first, with whether there are older (`has_more`) and newer
  (`has_newer`) ones. By `opts`: the latest; `"before"` a message's id or its
  `seq`, the ones before it; `"after"`, the ones after it (by `seq`, also when
  that message is gone, ADR 0214); `"around"`, the message itself with
  half a page on each side (opening an old message, a search result or a pin).
  `{:error, {:invalid, key}}` for an unknown message.
  """
  def history(schema, field, value, opts, scope \\ & &1) do
    size = limits()[:page_size]
    base = from(m in schema, where: field(m, ^field) == ^value, preload: :author) |> scope.()

    case Map.take(opts, ["before", "after", "around"]) |> Enum.to_list() do
      [] ->
        {:ok, older(base, size)}

      [{key, id}] ->
        with {:ok, seq} <- place_of(base, key, id) |> invalid(key) do
          case key do
            "before" -> {:ok, older(where(base, [m], m.seq < ^seq), size)}
            "after" -> {:ok, newer(where(base, [m], m.seq > ^seq), size)}
            "around" -> {:ok, around(base, seq, size)}
          end
        end

      _ ->
        {:error, {:invalid, "before"}}
    end
  end

  # The newest `size` (and whether older ones remain), oldest first.
  defp older(query, size) do
    rows = Repo.all(from m in query, order_by: [desc: m.seq], limit: ^(size + 1))

    %{
      messages: rows |> Enum.take(size) |> Enum.reverse(),
      has_more: length(rows) > size,
      has_newer: false
    }
  end

  # The oldest `size` (and whether newer ones remain).
  defp newer(query, size) do
    rows = Repo.all(from m in query, order_by: [asc: m.seq], limit: ^(size + 1))
    %{messages: Enum.take(rows, size), has_more: true, has_newer: length(rows) > size}
  end

  defp around(query, seq, size) do
    half = div(size, 2)
    before = older(where(query, [m], m.seq < ^seq), half)
    rest = newer(where(query, [m], m.seq >= ^seq), half + 1)

    %{
      messages: before.messages ++ rest.messages,
      has_more: before.has_more,
      has_newer: rest.has_newer
    }
  end

  @max_seq 0x7FFFFFFFFFFFFFFF

  defp place_of(base, key, value) when key in ["before", "after"] and is_binary(value) do
    case Integer.parse(value) do
      {seq, ""} when seq in 0..@max_seq -> {:ok, seq}
      _ -> seq_of(base, value)
    end
  end

  defp place_of(base, _key, id), do: seq_of(base, id)

  defp seq_of(base, id) do
    with {:ok, id} <- Ecto.UUID.cast(id),
         seq when is_integer(seq) <-
           Repo.one(from(m in exclude(base, :preload), where: m.id == ^id, select: m.seq)) do
      {:ok, seq}
    else
      _ -> :error
    end
  end

  defp invalid({:ok, value}, _key), do: {:ok, value}
  defp invalid(_, key), do: {:error, {:invalid, key}}

  @doc """
  Sends an end-to-end encrypted message to a text channel (ADR 0030) and
  announces it to the community. `content` is the ciphertext the author's app
  sealed with the community's key; `params` holds its `"key_version"` (the
  current one), the blind index `"search_tokens"`, and (ADR 0017) the
  `"mentions"` (user ids the app picked out of the text) and `"mention"`
  (`"everyone"` or `"here"`, moderators and the owner only), the
  `"reply_to"` id and the `"attachments"` ids, and the `"thread"` (ADR 0040)
  it is written in, if any. The server cannot read the text.
  """
  def send_message(%User{} = user, channel_id, content, params \\ %{}) do
    with {:ok, channel, membership} <- message_channel(user, channel_id, :send_message),
         do:
           once(Message, user, {:channel_id, channel.id}, params, fn ->
             send_new(user, channel, membership, content, params)
           end)
  end

  @doc """
  Sends a message once (ADR 0196). The author's app gives each a number
  (`"client_id"`, a UUID): when the answer was lost on the way it asks again
  with the same one, and gets the message that was made. `fun` makes it.
  """
  def once(schema, user, place, params, fun) do
    Nosilence.Once.run(params, &sent_before(schema, user, place, &1), fn _ -> fun.() end)
  end

  defp sent_before(schema, user, {field, place_id}, client_id) do
    found =
      Repo.one(
        from m in schema,
          where:
            m.author_id == ^user.id and m.client_id == ^client_id and
              field(m, ^field) == ^place_id
      )

    if found do
      [message] = with_reply_previews([Map.put(found, :author, user)], schema)
      {:ok, message}
    end
  end

  defp send_new(user, channel, membership, content, params) do
    with :ok <- Communities.may_write(channel, membership),
         {:ok, root} <- thread_root(channel.id, params["thread"], user.id),
         :ok <- Nosilence.AutoModeration.check_pace(channel, membership, root),
         {:ok, files} <- Nosilence.Attachments.prepare(user, params["attachments"], :refs),
         {:ok, sealed} <- sealed(channel, content, params),
         {:ok, ids, scope} <- validate_mentions(channel, membership, user, params),
         {:ok, original} <- reply_target(Message, :channel_id, channel.id, params),
         :ok <- same_thread(original, root),
         {:ok, poll} <- Polls.prepare(params),
         :ok <- message_allowed(user),
         # Last: only a message that goes uses the turn up.
         :ok <- Nosilence.AutoModeration.take_turn(channel, membership, root) do
      ids = notify_replied(ids, original, user, &member_of_community?(channel.community_id, &1))

      row =
        %Message{
          channel_id: channel.id,
          author_id: user.id,
          client_id: params["client_id"],
          content: sealed.content,
          encryption: @encryption,
          key_version: sealed.key_version,
          search_tokens: sealed.search_tokens,
          mentions: ids,
          mention_scope: scope,
          reply_to_id: original && original.id,
          attachments: files,
          poll: poll,
          thread_id: root && root.id
        }

      with {:ok, message} <- Nosilence.Attachments.insert_with(row, files, :message) do
        message = message |> Map.put(:author, user) |> with_reply_preview(original)

        # Writing somewhere means you have caught up with it.
        if root,
          do: Threads.replied(root, message, ids),
          else: advance_read(user.id, channel, message)

        Events.broadcast(channel.community_id, "message_created", to_payload(message))
        Nosilence.Metrics.count("messages")
        {:ok, message}
      end
    end
  end

  @doc """
  Whether the user may write in a channel (and its `thread`, if any) now: the
  check a scheduled message (ADR 0121) passes when set. `{:ok, channel}`.
  """
  def writable_channel(%User{} = user, channel_id, thread) do
    with {:ok, channel, membership} <- message_channel(user, channel_id, :send_message),
         :ok <- Communities.may_write(channel, membership),
         {:ok, _root} <- thread_root(channel.id, thread, user.id),
         do: {:ok, channel}
  end

  # A reply (ADR 0021) answers a message of the same flow: the channel's own,
  # or the same thread (its first message counts as part of it).
  defp same_thread(nil, _root), do: :ok
  defp same_thread(%{thread_id: nil}, nil), do: :ok
  defp same_thread(%{id: id}, %{id: id}), do: :ok
  defp same_thread(%{thread_id: id}, %{id: id}), do: :ok
  defp same_thread(_original, _root), do: {:error, {:invalid, "reply_to"}}

  @doc "Checks a channel message's ciphertext, key version and blind index (`GroupKeys.sealed/3`)."
  def sealed(channel, content, params),
    do: Nosilence.GroupKeys.sealed({:community, channel.community_id}, content, params)

  ## Read state (ADR 0010)

  @doc """
  Moves the user's read position in a text channel forward to `message_id`
  (never backwards). `:ok`, or `{:error, :not_found}`.
  """
  def mark_read(%User{} = user, channel_id, message_id) do
    with {:ok, channel, _} <- message_channel(user, channel_id, :view),
         {:ok, id} <- Ecto.UUID.cast(message_id),
         %Message{} = message <-
           Repo.one(
             from m in Message,
               where: m.id == ^id and m.channel_id == ^channel.id and is_nil(m.thread_id)
           ) do
      advance_read(user.id, channel, message)
      :ok
    else
      _ -> {:error, :not_found}
    end
  end

  defp advance_read(user_id, channel, %Message{id: id, seq: seq}) do
    now = DateTime.utc_now()

    {moved, _} =
      Repo.insert_all(
        ReadState,
        [
          %{
            user_id: user_id,
            channel_id: channel.id,
            last_read_message_id: id,
            last_read_seq: seq,
            updated_at: now
          }
        ],
        conflict_target: [:user_id, :channel_id],
        # Only forward: an older message never moves the position back.
        on_conflict:
          from(r in ReadState,
            where: r.last_read_seq < ^seq,
            update: [set: [last_read_message_id: ^id, last_read_seq: ^seq, updated_at: ^now]]
          )
      )

    # The user's other apps count it as read too (ADR 0195).
    if moved > 0,
      do:
        Events.to_user(user_id, "channel_read", %{
          community_id: channel.community_id,
          channel_id: channel.id,
          seq: seq
        })
  end

  @doc """
  Someone who joins a community starts caught up with it (ADR 0214): what was
  written before is there to read, and is not news. Never moves a position
  back, for someone who returns.
  """
  def caught_up(user_id, community_id) do
    newest =
      from m in Message,
        where: m.channel_id == parent_as(:channel).id and is_nil(m.thread_id),
        order_by: [desc: m.seq],
        limit: 1,
        select: %{id: m.id, seq: m.seq}

    positions =
      from ch in Nosilence.Communities.Channel,
        as: :channel,
        inner_lateral_join: m in subquery(newest),
        on: true,
        where: ch.community_id == ^community_id,
        select: %{
          user_id: type(^user_id, :binary_id),
          channel_id: ch.id,
          last_read_message_id: m.id,
          last_read_seq: m.seq,
          updated_at: type(^DateTime.utc_now(), :utc_datetime_usec)
        }

    Repo.insert_all(ReadState, positions,
      conflict_target: [:user_id, :channel_id],
      on_conflict:
        from(r in ReadState,
          where: r.last_read_seq < fragment("EXCLUDED.last_read_seq"),
          update: [
            set: [
              last_read_message_id: fragment("EXCLUDED.last_read_message_id"),
              last_read_seq: fragment("EXCLUDED.last_read_seq"),
              updated_at: fragment("EXCLUDED.updated_at")
            ]
          ]
        )
    )

    :ok
  end

  defp read_state(user, channel_id) do
    Repo.one(
      from r in ReadState,
        where: r.user_id == ^user.id and r.channel_id == ^channel_id,
        select: %{message_id: r.last_read_message_id, seq: r.last_read_seq}
    )
  end

  @unread_cap 100

  @doc """
  Unread messages from others per text channel, `%{channel_id => count}`,
  counted up to 100 (the client shows "99+"). Without a read position, every
  message from others counts. One query for any number of channels.
  """
  def unread_counts(user, channel_ids), do: only_counts(unread_counted(user, channel_ids))

  @doc """
  `unread_counts/2` with how far each count goes, `%{channel_id => {count,
  seq}}`: the `seq` of the newest message in it (nil: none). An app that hears
  of a message live knows from it whether the count has it already (ADR 0175).
  """
  def unread_counted(%User{id: user_id}, channel_ids) do
    # An emptied message (its thread remains) has nothing to read.
    counted_each(
      channel_ids,
      from(m in Message,
        left_join: r in ReadState,
        on: r.channel_id == m.channel_id and r.user_id == ^user_id,
        where:
          m.channel_id == parent_as(:each).id and is_nil(m.thread_id) and
            is_nil(m.deleted_at) and (is_nil(m.author_id) or m.author_id != ^user_id) and
            (is_nil(r.last_read_seq) or m.seq > r.last_read_seq),
        select: %{id: m.id, seq: m.seq},
        limit: @unread_cap
      )
    )
  end

  @doc """
  Unread messages from others that mention the user (by name, or everyone/here),
  per text channel, `%{channel_id => count}`, counted up to 100 (ADR 0018).
  In a thread (ADR 0040) the count goes by the thread's read position, and
  everyone/here reach only its followers. One query for any number of channels.
  """
  def mention_counts(user, channel_ids), do: only_counts(mentions_counted(user, channel_ids))

  @doc "`mention_counts/2` with how far each count goes, as `unread_counted/2`."
  def mentions_counted(%User{id: user_id}, channel_ids) do
    blocked = Nosilence.Social.blocked_ids(user_id)

    counted_each(
      channel_ids,
      from(m in Message,
        left_join: r in ReadState,
        on: r.channel_id == m.channel_id and r.user_id == ^user_id,
        left_join: f in Threads.Follow,
        on: f.thread_id == m.thread_id and f.user_id == ^user_id,
        where:
          m.channel_id == parent_as(:each).id and
            (is_nil(m.author_id) or (m.author_id != ^user_id and m.author_id not in ^blocked)) and
            ((is_nil(m.thread_id) and (is_nil(r.last_read_seq) or m.seq > r.last_read_seq) and
                (fragment("? = ANY(?)", type(^user_id, :binary_id), m.mentions) or
                   not is_nil(m.mention_scope))) or
               (not is_nil(m.thread_id) and m.seq > coalesce(f.last_read_seq, 0) and
                  (fragment("? = ANY(?)", type(^user_id, :binary_id), m.mentions) or
                     (not is_nil(m.mention_scope) and f.following)))),
        select: %{id: m.id, seq: m.seq},
        limit: @unread_cap
      )
    )
  end

  @doc """
  Counts, for each id, the rows `limited` gives for it: `%{id => count}`, 0
  where there are none. `limited` refers to the id as `parent_as(:each).id`
  and carries its own `limit`, so each count stops at that limit (ADR 0060).

  It is one query, whatever the number of ids: the ids are unnested and
  `limited` runs for each as a lateral subquery, using the same indexes as
  before (`messages (channel_id, seq)`), instead of one query per id.
  """
  def count_each(ids, limited), do: only_counts(counted_each(ids, limited))

  defp only_counts(counted), do: Map.new(counted, fn {id, {count, _to}} -> {id, count} end)

  # The count and its newest row in one query: read apart, a message between
  # the two would be in one and not in the other.
  defp counted_each([], _limited), do: %{}

  defp counted_each(ids, limited) do
    ids = Enum.uniq(ids)

    from(e in fragment("SELECT unnest(?::uuid[]) AS id", type(^ids, {:array, Ecto.UUID})),
      as: :each,
      left_lateral_join: row in subquery(limited),
      on: true,
      group_by: e.id,
      select: {type(e.id, Ecto.UUID), {count(row.id), max(row.seq)}}
    )
    |> Repo.all()
    |> Map.new()
  end

  @doc "Read positions, for the user's data export."
  def read_states_of(%User{id: user_id}) do
    Repo.all(
      from r in ReadState,
        join: ch in assoc(r, :channel),
        join: c in assoc(ch, :community),
        where: r.user_id == ^user_id,
        select: %{
          community: c.name,
          channel: ch.name,
          read_up_to_message: r.last_read_message_id,
          updated_at: r.updated_at
        }
    )
  end

  defp message_allowed(user) do
    case Nosilence.RateLimit.hit(:message, user.id) do
      :ok -> :ok
      {:error, :rate_limited, ms} -> {:error, :sending_too_fast, ms}
    end
  end

  @max_edits 3

  @doc "The longest a message's text may be."
  def max_message_length, do: limits()[:max_message_length]

  @doc "The number of times a message can be edited."
  def max_edits, do: @max_edits

  @doc """
  Replaces the content (and the mentions) of the user's own message with a
  new ciphertext, sealed with the current key, at most `max_edits/0` times.
  The previous content is kept, sealed, for the edit history (ADR 0122).
  """
  def edit_message(%User{} = user, message_id, content, params \\ %{}) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %Message{author_id: author} = message when author == user.id <- live(id),
         :ok <- not_a_poll(message),
         {:ok, channel, membership} <- message_channel(user, message.channel_id, :send_message),
         # New words are writing (ADR 0212): not in an announcement channel.
         :ok <- Communities.may_write(channel, membership),
         {:ok, sealed} <- sealed(channel, content, params),
         {:ok, ids, scope} <- validate_mentions(channel, membership, user, params),
         # Still a reply: whom it answers stays named.
         original = message.reply_to_id && Repo.get(Message, message.reply_to_id),
         ids =
           notify_replied(ids, original, user, &member_of_community?(channel.community_id, &1)),
         {1, [message]} <- count_edit(message.id, sealed, ids, scope) do
      message = Map.put(message, :author, user)
      Events.broadcast(channel.community_id, "message_updated", to_payload(message))
      {:ok, message}
    else
      %Message{} -> {:error, :forbidden}
      {0, []} -> {:error, :edit_limit}
      {:error, %Ecto.Changeset{}} = error -> error
      # Why it may not be: a timeout, the rules, an announcement channel.
      {:error, _} = error -> error
      _ -> {:error, :not_found}
    end
  end

  @doc "A poll's words cannot change once people vote on them (ADR 0039)."
  def not_a_poll(%{poll: poll}) when is_map(poll), do: {:error, {:invalid, "poll"}}
  def not_a_poll(_message), do: :ok

  # Locked while it changes, so two edits at once cannot both pass the
  # limit; the version it had goes into the edit history (ADR 0122).
  defp count_edit(id, sealed, mentions, scope) do
    Nosilence.EditHistory.edit(Message, :message_id, id, @max_edits,
      content: sealed.content,
      key_version: sealed.key_version,
      search_tokens: sealed.search_tokens,
      mentions: mentions,
      mention_scope: scope
    )
  end

  @doc """
  A channel message's earlier versions (ADR 0122), oldest first: for its
  author and for those who may delete anyone's messages.
  """
  def edit_history(%User{} = user, message_id) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %Message{} = message <- live(id),
         {:ok, _channel, membership} <- message_channel(user, message.channel_id, :view) do
      if message.author_id == user.id or Policy.can?(membership, :delete_any_message),
        do: {:ok, Nosilence.EditHistory.versions(:message_id, message.id)},
        else: {:error, :forbidden}
    else
      {:error, :forbidden} -> {:error, :forbidden}
      _ -> {:error, :not_found}
    end
  end

  @max_mentions 20

  # Mentioned people must be members of the community; anyone else is dropped
  # (they could not read the message). People who blocked the author are
  # dropped too, silently: the block is never revealed (ADR 0019). Everyone and
  # here need the permission.
  defp validate_mentions(channel, membership, author, params) when is_map(params) do
    scope = params["mention"]

    with {:ok, ids} <- mention_ids(params["mentions"]),
         :ok <- mention_scope(scope, membership) do
      members =
        Repo.all(
          from m in Membership,
            where: m.community_id == ^channel.community_id and m.user_id in ^ids,
            select: m.user_id
        )

      blocking = Nosilence.Social.blocking(ids, author.id)
      {:ok, Enum.filter(ids, &(&1 in members and &1 not in blocking)), scope}
    end
  end

  defp validate_mentions(_channel, _membership, _author, _params), do: {:ok, [], nil}

  @doc "Checks mention ids from a client (at most 20 UUIDs): `{:ok, ids}` without repeats."
  def mention_ids(nil), do: {:ok, []}

  def mention_ids(ids) when is_list(ids) and length(ids) <= @max_mentions do
    Enum.reduce_while(ids, {:ok, []}, fn id, {:ok, acc} ->
      case Ecto.UUID.cast(id) do
        {:ok, id} -> {:cont, {:ok, [id | acc]}}
        :error -> {:halt, {:error, {:invalid, "mentions"}}}
      end
    end)
    |> case do
      {:ok, ids} -> {:ok, ids |> Enum.reverse() |> Enum.uniq()}
      error -> error
    end
  end

  def mention_ids(_), do: {:error, {:invalid, "mentions"}}

  defp mention_scope(nil, _membership), do: :ok

  defp mention_scope(scope, membership) when scope in ["everyone", "here"] do
    if Policy.can?(membership, :mention_everyone), do: :ok, else: {:error, :forbidden}
  end

  defp mention_scope(_scope, _membership), do: {:error, {:invalid, "mention"}}

  @doc """
  Adds (`add?` true) or removes the user's reaction on a channel message and
  tells the community. `:ok` or an error.
  """
  def react(%User{} = user, message_id, emoji, add?) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %Message{} = message <- live(id),
         {:ok, channel, _} <- message_channel(user, message.channel_id, :send_message),
         {:ok, changed?} <-
           Reactions.set(:channel, message.id, user.id, emoji, add?, channel.community_id) do
      if changed? do
        Events.broadcast(channel.community_id, "reaction_changed", %{
          message_id: message.id,
          channel_id: channel.id,
          emoji: emoji,
          user_id: user.id,
          added: add?
        })
      end

      :ok
    else
      {:error, _} = error -> error
      {:error, _, _, _} = error -> error
      _ -> {:error, :not_found}
    end
  end

  ## Polls (ADR 0039)

  @doc """
  Sets the user's choices on a channel message's poll (option numbers; none
  takes the vote back) and tells the community the new counts. Writing rules
  apply, as for reactions. `:ok` or an error.
  """
  def vote(%User{} = user, message_id, choices) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %Message{} = message <- Repo.get(Message, id),
         {:ok, channel, _} <- message_channel(user, message.channel_id, :send_message),
         :ok <- vote_allowed(user),
         {:ok, _} <-
           Polls.vote(:channel, message, user.id, choices, fn totals ->
             tell_votes(channel.community_id, message, user.id, choices, totals)
           end) do
      if choices != [], do: Nosilence.Inbox.group_joined(message, user.id)
      :ok
    else
      {:error, _} = error -> error
      {:error, _, _, _} = error -> error
      _ -> {:error, :not_found}
    end
  end

  @doc """
  Someone who left the community gives up their places in the groups still
  open there (ADR 0205): nobody else could take them.
  """
  def leave_groups(community_id, user_id) do
    Repo.all(
      from v in Polls.ChannelVote,
        join: m in Message,
        on: m.id == v.message_id,
        join: ch in assoc(m, :channel),
        where:
          ch.community_id == ^community_id and v.user_id == ^user_id and
            fragment("?->>'kind' = 'lfg'", m.poll),
        select: m
    )
    |> Enum.each(fn message ->
      # Closed ones stay as they were.
      Polls.vote(
        :channel,
        message,
        user_id,
        [],
        &tell_votes(community_id, message, user_id, [], &1)
      )
    end)
  end

  defp tell_votes(community_id, message, user_id, choices, totals) do
    Events.broadcast(
      community_id,
      "poll_changed",
      Map.merge(totals, %{
        message_id: message.id,
        channel_id: message.channel_id,
        user_id: user_id,
        choices: Enum.sort(Enum.uniq(choices)),
        ended_at: nil
      })
    )
  end

  @doc "Votes share the reactions' rate limit."
  def vote_allowed(user) do
    case Nosilence.RateLimit.hit(:reaction, user.id) do
      :ok -> :ok
      {:error, :rate_limited, ms} -> {:error, :rate_limited, :reaction, ms}
    end
  end

  @doc "Ends a poll early: its author, or a moderator or the owner."
  def end_poll(%User{} = user, message_id) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %Message{} = message <- Repo.get(Message, id),
         {:ok, channel, membership} <- message_channel(user, message.channel_id, :view),
         :ok <-
           if(message.author_id == user.id,
             do: :ok,
             else: Communities.allowed(membership, :delete_any_message)
           ),
         {:ok, poll} <- Polls.finish(message) do
      Events.broadcast(channel.community_id, "poll_changed", %{
        message_id: message.id,
        channel_id: channel.id,
        ended_at: poll["ended_at"]
      })

      :ok
    else
      {:error, _} = error -> error
      _ -> {:error, :not_found}
    end
  end

  @doc "Who picked `option` on a channel message's poll."
  def poll_voters(%User{} = user, message_id, option) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %Message{} = message <- Repo.get(Message, id),
         {:ok, _, _} <- message_channel(user, message.channel_id, :view),
         {option, ""} <- Integer.parse(to_string(option)) do
      {:ok, Polls.voters(:channel, message.id, option)}
    else
      {:error, _} = error -> error
      _ -> {:error, :not_found}
    end
  end

  ## Threads (ADR 0040)

  @doc """
  Moves the user's read position in the thread of `root_id` forward to
  `message_id`, one of its replies. `:ok`, or `{:error, :not_found}`.
  """
  def mark_thread_read(%User{} = user, channel_id, root_id, message_id) do
    with {:ok, channel, _} <- message_channel(user, channel_id, :view),
         {:ok, root} <- thread_root(channel.id, root_id, nil),
         {:ok, id} <- cast_id(message_id),
         seq when is_integer(seq) <-
           Repo.one(
             from m in Message, where: m.id == ^id and m.thread_id == ^root.id, select: m.seq
           ) do
      if Threads.mark_read(user.id, root.id, seq),
        do: Events.to_user(user.id, "thread_read", %{channel_id: channel.id})

      :ok
    else
      _ -> {:error, :not_found}
    end
  end

  @doc "Follows (`true`) or stops following the thread of `root_id`."
  def follow_thread(%User{} = user, channel_id, root_id, follow?) do
    with {:ok, channel, _} <- message_channel(user, channel_id, :view),
         {:ok, root} <- thread_root(channel.id, root_id, nil) do
      Threads.set_following(user.id, root, follow?)

      # The user's other apps show it as followed, or not (ADR 0215).
      Events.to_user(user.id, "thread_followed", %{
        channel_id: channel.id,
        thread_id: root.id,
        following: follow?
      })
    else
      {:error, {:invalid, _}} -> {:error, :not_found}
      error -> error
    end
  end

  @doc "A channel's threads, the latest reply first, with their summaries."
  def list_threads(%User{} = user, channel_id) do
    with {:ok, channel, _} <- message_channel(user, channel_id, :view) do
      {:ok,
       channel.id |> Threads.roots() |> with_reply_previews(Message) |> with_threads(user.id)}
    end
  end

  ## Pins (ADR 0023)

  @max_pins 5
  def max_pins, do: @max_pins

  @doc """
  Pins (`pin?` true) or unpins a channel message: moderators and the owner
  only, at most #{@max_pins} pinned per channel. Tells the community.
  """
  def pin(%User{} = user, message_id, pin?) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %Message{thread_id: nil} = message <- live(id),
         {:ok, channel, membership} <- message_channel(user, message.channel_id, :view),
         :ok <- Communities.allowed(membership, :pin_message),
         {:ok, message, changed?} <- set_pin(Message, :channel_id, message, pin?) do
      if changed?,
        do:
          Events.broadcast(
            channel.community_id,
            "message_updated",
            to_payload(Repo.preload(message, :author))
          )

      :ok
    else
      {:error, _} = error -> error
      _ -> {:error, :not_found}
    end
  end

  @doc "The pinned messages of a text channel, the latest pinned first."
  def list_pinned(%User{} = user, channel_id) do
    with {:ok, channel, _} <- message_channel(user, channel_id, :view) do
      {:ok, pinned(Message, :channel_id, channel.id)}
    end
  end

  @doc """
  A page of a channel's messages that carry files, threads' replies included,
  the newest first (the media gallery, ADR 0162): `%{messages: [...],
  has_more: boolean}`. `opts["before"]` is the `seq` to go on from. The server
  does not know what the files are: the apps open them and sort them out.
  """
  def list_with_files(%User{} = user, channel_id, opts \\ %{}) do
    with {:ok, channel, _} <- message_channel(user, channel_id, :view),
         do: with_files(Message, :channel_id, channel.id, opts)
  end

  @doc false
  # Shared with conversations, as `history/5`.
  def with_files(schema, field, value, opts) do
    size = limits()[:page_size]

    with {:ok, before} <- before_seq(opts["before"]) do
      rows =
        Repo.all(
          from m in schema,
            where: field(m, ^field) == ^value and fragment("cardinality(?) > 0", m.attachments),
            where: ^before,
            order_by: [desc: m.seq],
            limit: ^(size + 1),
            preload: :author
        )

      {:ok, %{messages: Enum.take(rows, size), has_more: length(rows) > size}}
    end
  end

  # Up to what the column holds: a larger number is not a place in the list.
  defp before_seq(nil), do: {:ok, true}

  defp before_seq(given) do
    case is_binary(given) && Integer.parse(given) do
      {seq, ""} when seq in 0..0x7FFFFFFFFFFFFFFF -> {:ok, dynamic([m], m.seq < ^seq)}
      _ -> {:error, {:invalid, "before"}}
    end
  end

  @doc false
  # Shared with conversations: `field` names the channel or the conversation.
  # In turn (ADR 0212): of many pins at once, only as many as there is room for.
  def set_pin(schema, field, message, pin?) do
    place = Map.fetch!(message, field)
    holder = if field == :channel_id, do: Communities.Channel, else: Nosilence.Social.Conversation

    Repo.in_turn(holder, place, fn ->
      case Repo.get(schema, message.id, log: false) do
        nil -> {:error, :not_found}
        message -> set_pin_now(schema, field, message, pin?)
      end
    end)
  end

  defp set_pin_now(schema, field, message, pin?) do
    cond do
      pin? == not is_nil(message.pinned_at) ->
        {:ok, message, false}

      pin? and pinned_count(schema, field, Map.fetch!(message, field)) >= @max_pins ->
        {:error, :pin_limit}

      true ->
        at = if pin?, do: DateTime.utc_now()

        {1, [message]} =
          from(m in schema, where: m.id == ^message.id, select: m)
          |> Repo.update_all([set: [pinned_at: at]], log: false)

        {:ok, message, true}
    end
  end

  @doc false
  def pinned(schema, field, value) do
    from(m in schema,
      where: field(m, ^field) == ^value and not is_nil(m.pinned_at),
      order_by: [desc: m.pinned_at],
      preload: :author
    )
    |> Repo.all()
    |> with_reply_previews(schema)
  end

  defp pinned_count(schema, field, value) do
    Repo.aggregate(
      from(m in schema, where: field(m, ^field) == ^value and not is_nil(m.pinned_at)),
      :count
    )
  end

  @doc "Deletes a message. Authors delete their own; the owner can delete any."
  def delete_message(%User{} = user, message_id) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %Message{} = message <- live(id),
         {:ok, channel, membership} <- message_channel(user, message.channel_id, :view),
         :ok <-
           if(message.author_id == user.id,
             do: :ok,
             else: Communities.allowed(membership, :delete_any_message)
           ) do
      removed = remove_messages([message.id])
      announce_removed(channel.community_id, removed)
      :ok
    else
      {:error, _} = error -> error
      _ -> {:error, :not_found}
    end
  end

  # Not an emptied first message (ADR 0040).
  defp live(id), do: Repo.one(from m in Message, where: m.id == ^id and is_nil(m.deleted_at))

  @doc """
  Deletes the messages `ids` with their files (ADR 0040): a thread's first
  message whose thread still has others' replies is emptied instead (its
  content, author, files, reactions and votes go; its place stays), and an
  emptied one whose last reply goes is deleted. Returns `%{deleted: [%{id,
  channel_id, thread_id}], emptied: [%Message{}]}` for the caller to announce.
  """
  def remove_messages([]), do: %{deleted: [], emptied: []}

  def remove_messages(ids) do
    kept =
      Repo.all(
        from m in Message,
          where: m.thread_id in ^ids and m.id not in ^ids,
          distinct: true,
          select: m.thread_id
      )

    gone = ids -- kept
    Enum.each(ids, &Nosilence.Attachments.delete_for(:message, &1))

    {_, deleted} =
      Repo.delete_all(
        from(m in Message,
          where: m.id in ^gone,
          select: %{id: m.id, channel_id: m.channel_id, thread_id: m.thread_id}
        )
      )

    # An emptied message says nothing any more, before or now.
    :ok = Nosilence.EditHistory.forget(:message_id, kept)

    {_, emptied} =
      from(m in Message, where: m.id in ^kept, select: m)
      |> Repo.update_all(
        [
          set: [
            content: "",
            search_tokens: [],
            author_id: nil,
            mentions: [],
            mention_scope: nil,
            attachments: [],
            poll: nil,
            pinned_at: nil,
            reply_to_id: nil,
            deleted_at: DateTime.utc_now()
          ]
        ],
        log: false
      )

    Repo.delete_all(from r in Reactions.ChannelReaction, where: r.message_id in ^kept)
    Repo.delete_all(from v in Polls.ChannelVote, where: v.message_id in ^kept)

    # Emptied first messages left with no reply go too.
    threads = for(%{thread_id: t} <- deleted, t, do: t) |> Enum.uniq()

    {_, shells} =
      Repo.delete_all(
        from(r in Message,
          as: :root,
          where:
            r.id in ^threads and not is_nil(r.deleted_at) and
              not exists(from m in Message, where: m.thread_id == parent_as(:root).id),
          select: %{id: r.id, channel_id: r.channel_id, thread_id: r.thread_id}
        )
      )

    %{
      deleted: deleted ++ shells,
      emptied: with_threads(Enum.map(emptied, &%{&1 | author: nil}), nil)
    }
  end

  @doc "Announces what `remove_messages/1` did to the community."
  def announce_removed(community_id, %{deleted: deleted, emptied: emptied}) do
    for d <- deleted, do: Events.broadcast(community_id, "message_deleted", d)
    for m <- emptied, do: Events.broadcast(community_id, "message_updated", to_payload(m))
    :ok
  end

  @doc "Every message the user wrote, for their data export."
  def messages_by(%User{id: user_id}) do
    Repo.all(
      from m in Message,
        join: ch in assoc(m, :channel),
        join: c in assoc(ch, :community),
        where: m.author_id == ^user_id,
        order_by: m.inserted_at,
        select: %{
          community: c.name,
          channel: ch.name,
          content: m.content,
          encryption: m.encryption,
          key_version: m.key_version,
          sent_at: m.inserted_at
        }
    )
    # End-to-end encrypted (ADR 0030): the server cannot open them; the export
    # carries the ciphertext (Base64) and its key version, as the apps receive it.
    |> Enum.map(fn m ->
      m
      |> Map.drop([:content, :encryption, :key_version])
      |> Map.merge(content_payload(m))
    end)
  end

  @doc """
  Deletes every message the user wrote (account deletion, if they ask for it);
  threads others replied in keep an emptied first message (ADR 0040).
  """
  def delete_messages_by(%User{id: user_id}) do
    ids = Repo.all(from m in Message, where: m.author_id == ^user_id, select: m.id)
    %{deleted: deleted, emptied: emptied} = remove_messages(ids)
    length(deleted) + length(emptied)
  end

  @doc """
  The client-facing shape of a message, used by the API and the gateway.
  `reactions` come from `Nosilence.Reactions.summary/3`; live events leave them
  out (`nil`): the apps keep the reactions they have.
  """
  def to_payload(%Message{} = m, reactions \\ nil, poll_votes \\ nil) do
    m
    |> content_payload()
    |> Map.merge(%{
      id: m.id,
      seq: m.seq,
      channel_id: m.channel_id,
      edited_at: m.edited_at,
      edits_left: @max_edits - m.edit_count,
      author: m.author && author(m.author),
      mentions: m.mentions,
      mention: m.mention_scope,
      reply_to: reply_preview(m),
      reactions: reactions,
      poll: m.poll,
      poll_votes: poll_votes,
      thread_id: m.thread_id,
      thread: thread_payload(m.thread_summary),
      deleted: not is_nil(m.deleted_at),
      pinned: not is_nil(m.pinned_at),
      attachments: Nosilence.Attachments.to_payload(m.attachments),
      inserted_at: m.inserted_at
    })
    |> Map.merge(webhook_payload(m))
  end

  # A webhook's post (ADR 0123): who posted it, its picture and its card.
  defp webhook_payload(%Message{webhook_name: nil}), do: %{}

  defp webhook_payload(%Message{} = m),
    do: %{
      webhook: %{id: m.webhook_id, name: m.webhook_name, avatar: m.webhook_avatar},
      embed: m.embed
    }

  # The pictures of the webhooks that posted some of `messages`.
  defp with_webhook_avatars(messages) do
    versions =
      Nosilence.Webhooks.avatar_versions(for m <- messages, m.webhook_id, do: m.webhook_id)

    for m <- messages, do: %{m | webhook_avatar: versions[m.webhook_id]}
  end

  defp thread_payload(nil), do: nil

  defp thread_payload(t),
    do: %{replies: t.replies, last_at: t.last_at, following: t.following, unread: t.unread}

  @doc """
  A message's content for the apps: the `ciphertext` (Base64) and the
  `key_version` it was sealed with, which only members' apps can open
  (ADR 0030, 0031).
  """
  def content_payload(%{content: content, key_version: nil}), do: %{text: content}

  def content_payload(%{content: content, key_version: version}),
    do: %{ciphertext: Base.encode64(content), key_version: version}

  ## Replies (ADR 0021)

  @doc """
  The message `params["reply_to"]` names, which must be in the same place
  (`field` = `value`, the channel or the conversation): `{:ok, message}`,
  `{:ok, nil}` when there is none, or an error.
  """
  def reply_target(schema, field, value, params) do
    case params do
      %{"reply_to" => id} when is_binary(id) ->
        with {:ok, id} <- Ecto.UUID.cast(id),
             %{} = original <-
               Repo.one(from m in schema, where: m.id == ^id and field(m, ^field) == ^value) do
          {:ok, original}
        else
          _ -> {:error, {:invalid, "reply_to"}}
        end

      %{"reply_to" => nil} ->
        {:ok, nil}

      %{"reply_to" => _} ->
        {:error, {:invalid, "reply_to"}}

      _ ->
        {:ok, nil}
    end
  end

  @doc """
  A reply notifies the author of the original (Burak's choice): their id joins
  the mentions, unless it is the user, they are no longer there, or they
  blocked the user (dropped without a trace, as any mention).
  """
  def notify_replied(ids, nil, _user, _still_there?), do: ids

  def notify_replied(ids, original, user, still_there?) do
    author = original.author_id

    cond do
      is_nil(author) or author == user.id or author in ids -> ids
      not still_there?.(author) -> ids
      Nosilence.Social.blocking([author], user.id) != [] -> ids
      true -> ids ++ [author]
    end
  end

  defp member_of_community?(community_id, user_id),
    do:
      Repo.exists?(
        from m in Membership, where: m.community_id == ^community_id and m.user_id == ^user_id
      )

  @doc "Sets the reply previews of a list of messages with one query (`schema`: their kind)."
  def with_reply_previews(messages, schema) do
    ids = messages |> Enum.map(& &1.reply_to_id) |> Enum.reject(&is_nil/1) |> Enum.uniq()

    originals =
      if ids == [],
        do: %{},
        else:
          Map.new(Repo.all(from m in schema, where: m.id in ^ids, preload: :author), &{&1.id, &1})

    Enum.map(messages, fn m ->
      if m.reply_to_id,
        do: with_reply_preview(m, Map.get(originals, m.reply_to_id, :deleted)),
        else: m
    end)
  end

  @doc "Sets the reply preview of one message from its original (or `:deleted`)."
  def with_reply_preview(message, nil), do: message

  def with_reply_preview(message, :deleted),
    do: %{message | reply_preview: %{id: message.reply_to_id, deleted: true}}

  def with_reply_preview(message, %{deleted_at: %DateTime{}}),
    do: with_reply_preview(message, :deleted)

  def with_reply_preview(message, original) do
    original = Repo.preload(original, :author)

    %{
      message
      | reply_preview:
          %{
            id: original.id,
            author: original.author && author(original.author)
          }
          |> Map.merge(reply_content(original))
    }
  end

  # The original's ciphertext goes whole, for the app to open.
  defp reply_content(original), do: content_payload(original)

  @doc false
  def to_payload_reply(m), do: reply_preview(m)

  defp reply_preview(%{reply_to_id: nil}), do: nil
  defp reply_preview(%{reply_preview: %{} = preview}), do: preview
  # Not prepared (an edited message, for one): look the original up.
  defp reply_preview(%{reply_to_id: id} = m) do
    schema =
      if Map.has_key?(m, :channel_id), do: Message, else: Nosilence.Social.ConversationMessage

    case Repo.one(from o in schema, where: o.id == ^id) do
      nil -> %{id: id, deleted: true}
      original -> with_reply_preview(m, original).reply_preview
    end
  end

  @doc """
  Who put `emoji` on a channel message (names, at most 20) and how many in all
  (ADR 0018). Only for members of its community.
  """
  def reactors(%User{} = user, message_id, emoji) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %Message{} = message <- Repo.get(Message, id),
         {:ok, _, _} <- message_channel(user, message.channel_id, :view) do
      {:ok, Reactions.reactors(:channel, message.id, emoji)}
    else
      _ -> {:error, :not_found}
    end
  end

  @doc "The author as messages show them: name, picture version and look."
  def author(%User{} = u),
    do: %{id: u.id, display_name: u.display_name, avatar: u.avatar_version, look: u.look}

  # Text and voice channels alike hold messages (ADR 0037).
  defp message_channel(user, channel_id, action),
    do: Communities.authorize_channel(user, channel_id, action)

  @doc """
  Checks and trims a message text (also for conversation messages): `{:ok, text}`
  or `{:error, changeset}`.
  """
  def validate_text(text, opts \\ [])

  # A message with files may have no text.
  def validate_text(text, allow_empty: true) when text in [nil, ""], do: {:ok, ""}

  def validate_text(text, opts) do
    if opts[:allow_empty] && is_binary(text) && String.trim(text) == "",
      do: {:ok, ""},
      else: validate_text!(text)
  end

  defp validate_text!(text) do
    max = limits()[:max_message_length]
    text = if is_binary(text), do: String.trim(text), else: text

    {%{}, %{text: :string}}
    |> cast(%{text: text}, [:text])
    |> validate_required([:text])
    |> validate_length(:text, max: max)
    |> validate_change(:text, fn :text, value ->
      if Nosilence.Words.allowed?(value),
        do: [],
        else: [text: "contains characters that are not allowed"]
    end)
    |> apply_action(:insert)
    |> case do
      {:ok, %{text: text}} -> {:ok, text}
      error -> error
    end
  end

  defp limits, do: Application.fetch_env!(:nosilence, Nosilence.Messaging)
end
