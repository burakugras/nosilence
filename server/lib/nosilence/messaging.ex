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
  alias Nosilence.{Reactions, Repo}

  # Control characters (except tab and newline) and bidirectional overrides,
  # which can make text display differently from what was sent.
  @forbidden ~r/[\x{0000}-\x{0008}\x{000B}-\x{001F}\x{007F}\x{202A}-\x{202E}\x{2066}-\x{2069}]/u

  # Channel messages are sealed with a community key version (ADR 0030).
  @encryption "community"
  @max_ciphertext 65_536
  @max_tokens 600
  @token ~r/^[A-Za-z0-9_-]{11}$/

  @doc """
  One page of a text channel's history, oldest first. `"before"` (a message id)
  pages further back. Returns `%{messages: [...], has_more: boolean, read: read}`
  where `read` is where the user stopped reading (or nil).
  """
  def list_messages(%User{} = user, channel_id, opts \\ %{}) do
    with {:ok, channel, _} <- text_channel(user, channel_id, :view),
         {:ok, query} <- page_query(channel.id, Map.get(opts, "before")) do
      size = limits()[:page_size]

      rows =
        Repo.all(
          from m in query,
            order_by: [desc: m.seq],
            limit: ^(size + 1),
            preload: :author
        )

      messages = rows |> Enum.take(size) |> Enum.reverse() |> with_reply_previews(Message)

      {:ok,
       %{
         messages: messages,
         has_more: length(rows) > size,
         read: read_state(user, channel.id),
         reactions: Reactions.summary(:channel, Enum.map(messages, & &1.id), user.id)
       }}
    end
  end

  @doc """
  Sends an end-to-end encrypted message to a text channel (ADR 0030) and
  announces it to the community. `content` is the ciphertext the author's app
  sealed with the community's key; `params` holds its `"key_version"` (the
  current one), the blind index `"search_tokens"`, and (ADR 0017) the
  `"mentions"` (user ids the app picked out of the text) and `"mention"`
  (`"everyone"` or `"here"`, moderators and the owner only), the
  `"reply_to"` id and the `"attachments"` ids. The server cannot read the text.
  """
  def send_message(%User{} = user, channel_id, content, params \\ %{}) do
    with {:ok, channel, membership} <- text_channel(user, channel_id, :send_message),
         {:ok, files} <- Nosilence.Attachments.prepare(user, params["attachments"], :refs),
         {:ok, sealed} <- sealed(channel, content, params),
         {:ok, ids, scope} <- validate_mentions(channel, membership, user, params),
         {:ok, original} <- reply_target(Message, :channel_id, channel.id, params),
         :ok <- message_allowed(user) do
      ids = notify_replied(ids, original, user, &member_of_community?(channel.community_id, &1))

      message =
        Repo.insert!(
          %Message{
            channel_id: channel.id,
            author_id: user.id,
            content: sealed.content,
            encryption: @encryption,
            key_version: sealed.key_version,
            search_tokens: sealed.search_tokens,
            mentions: ids,
            mention_scope: scope,
            reply_to_id: original && original.id,
            attachments: files
          },
          log: false
        )
        |> Map.put(:author, user)
        |> with_reply_preview(original)

      :ok = Nosilence.Attachments.bind(files, :message, message.id)
      Events.broadcast(channel.community_id, "message_created", to_payload(message))
      Nosilence.Metrics.count("messages")
      # Writing in a channel means you have caught up with it.
      advance_read(user.id, channel.id, message)
      {:ok, message}
    end
  end

  @doc """
  Checks an encrypted message: ciphertext of a sane size, sealed with the
  community's current key (a new one is due after someone left), and a blind
  index of well-formed tokens. `{:error, :stale_key}` makes the app fetch the
  keys, or make the next version, and send again.
  """
  def sealed(channel, content, params) do
    {current, due} = Nosilence.CommunityKeys.current(channel.community_id)
    tokens = params["search_tokens"] || []

    cond do
      not is_binary(content) or byte_size(content) not in 1..@max_ciphertext ->
        {:error, {:invalid, "ciphertext"}}

      is_nil(current) or due or params["key_version"] != current ->
        {:error, :stale_key}

      not is_list(tokens) or length(tokens) > @max_tokens or
          not Enum.all?(tokens, &(is_binary(&1) and Regex.match?(@token, &1))) ->
        {:error, {:invalid, "search_tokens"}}

      true ->
        {:ok, %{content: content, key_version: current, search_tokens: Enum.uniq(tokens)}}
    end
  end

  ## Read state (ADR 0010)

  @doc """
  Moves the user's read position in a text channel forward to `message_id`
  (never backwards). `:ok`, or `{:error, :not_found}`.
  """
  def mark_read(%User{} = user, channel_id, message_id) do
    with {:ok, channel, _} <- text_channel(user, channel_id, :view),
         {:ok, id} <- Ecto.UUID.cast(message_id),
         %Message{} = message <-
           Repo.one(from m in Message, where: m.id == ^id and m.channel_id == ^channel.id) do
      advance_read(user.id, channel.id, message)
      :ok
    else
      _ -> {:error, :not_found}
    end
  end

  defp advance_read(user_id, channel_id, %Message{id: id, seq: seq}) do
    now = DateTime.utc_now()

    Repo.insert_all(
      ReadState,
      [
        %{
          user_id: user_id,
          channel_id: channel_id,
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
  message from others counts.
  """
  def unread_counts(%User{id: user_id}, channel_ids) do
    Map.new(channel_ids, fn channel_id ->
      unread =
        from m in Message,
          left_join: r in ReadState,
          on: r.channel_id == m.channel_id and r.user_id == ^user_id,
          where:
            m.channel_id == ^channel_id and
              (is_nil(m.author_id) or m.author_id != ^user_id) and
              (is_nil(r.last_read_seq) or m.seq > r.last_read_seq),
          select: m.id,
          limit: @unread_cap

      {channel_id, Repo.aggregate(subquery(unread), :count)}
    end)
  end

  @doc """
  Unread messages from others that mention the user (by name, or everyone/here),
  per text channel, `%{channel_id => count}`, counted up to 100 (ADR 0018).
  """
  def mention_counts(%User{id: user_id}, channel_ids) do
    blocked = Nosilence.Social.blocked_ids(user_id)

    Map.new(channel_ids, fn channel_id ->
      mentions =
        from m in Message,
          left_join: r in ReadState,
          on: r.channel_id == m.channel_id and r.user_id == ^user_id,
          where:
            m.channel_id == ^channel_id and
              (is_nil(m.author_id) or (m.author_id != ^user_id and m.author_id not in ^blocked)) and
              (is_nil(r.last_read_seq) or m.seq > r.last_read_seq) and
              (fragment("? = ANY(?)", type(^user_id, :binary_id), m.mentions) or
                 not is_nil(m.mention_scope)),
          select: m.id,
          limit: @unread_cap

      {channel_id, Repo.aggregate(subquery(mentions), :count)}
    end)
  end

  @max_recent 10

  @doc """
  The last 10 messages of a community that notify the user at their levels
  (ADR 0019): from others they did not block, in channels set to all messages,
  or mentioning them in channels set to only mentions. Newest first, each with
  its channel, author, a short text, whether it is unread and mentions them.
  """
  def recent_notifications(%User{id: user_id} = user, community_id) do
    with {:ok, _} <- Communities.authorize(user, community_id, :view) do
      channels =
        Repo.all(
          from ch in Nosilence.Communities.Channel,
            where: ch.community_id == ^community_id and ch.kind == "text",
            select: {ch.id, ch.name}
        )

      by_level =
        Enum.group_by(channels, fn {id, _} ->
          Nosilence.NotificationSettings.level(user_id, community_id, id)
        end)

      all = for {id, _} <- by_level["all"] || [], do: id
      mentions_only = for {id, _} <- by_level["mentions"] || [], do: id
      blocked = Nosilence.Social.blocked_ids(user_id)
      names = Map.new(channels)

      rows =
        Repo.all(
          from m in Message,
            left_join: r in ReadState,
            on: r.channel_id == m.channel_id and r.user_id == ^user_id,
            where:
              not is_nil(m.author_id) and m.author_id != ^user_id and m.author_id not in ^blocked and
                (m.channel_id in ^all or
                   (m.channel_id in ^mentions_only and
                      (fragment("? = ANY(?)", type(^user_id, :binary_id), m.mentions) or
                         not is_nil(m.mention_scope)))),
            order_by: [desc: m.inserted_at, desc: m.seq],
            limit: @max_recent,
            preload: :author,
            select: {m, r.last_read_seq}
        )

      {:ok,
       Enum.map(rows, fn {m, read_seq} ->
         # The app opens the ciphertext and shows the start of the text.
         m
         |> content_payload()
         |> Map.merge(%{
           message_id: m.id,
           channel_id: m.channel_id,
           channel_name: names[m.channel_id],
           author: author(m.author),
           inserted_at: m.inserted_at,
           unread: is_nil(read_seq) or m.seq > read_seq,
           mentioned: user_id in m.mentions or not is_nil(m.mention_scope)
         })
       end)}
    end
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

  @doc "The number of times a message can be edited."
  def max_edits, do: @max_edits

  @doc """
  Replaces the content (and the mentions) of the user's own message with a
  new ciphertext, sealed with the current key, at most `max_edits/0` times.
  The previous content is not kept.
  """
  def edit_message(%User{} = user, message_id, content, params \\ %{}) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %Message{author_id: author} = message when author == user.id <- Repo.get(Message, id),
         {:ok, channel, membership} <- text_channel(user, message.channel_id, :send_message),
         {:ok, sealed} <- sealed(channel, content, params),
         {:ok, ids, scope} <- validate_mentions(channel, membership, user, params),
         {1, [message]} <- count_edit(message.id, sealed, ids, scope) do
      message = Map.put(message, :author, user)
      Events.broadcast(channel.community_id, "message_updated", to_payload(message))
      {:ok, message}
    else
      %Message{} -> {:error, :forbidden}
      {0, []} -> {:error, :edit_limit}
      {:error, %Ecto.Changeset{}} = error -> error
      {:error, :forbidden} -> {:error, :forbidden}
      {:error, :stale_key} -> {:error, :stale_key}
      {:error, {:invalid, _}} = error -> error
      _ -> {:error, :not_found}
    end
  end

  # One statement, so two edits at once cannot both pass the limit.
  defp count_edit(id, sealed, mentions, scope) do
    from(m in Message, where: m.id == ^id and m.edit_count < @max_edits, select: m)
    # `log: false`: the query log would print the new content.
    |> Repo.update_all(
      [
        set: [
          content: sealed.content,
          key_version: sealed.key_version,
          search_tokens: sealed.search_tokens,
          edited_at: DateTime.utc_now(),
          mentions: mentions,
          mention_scope: scope
        ],
        inc: [edit_count: 1]
      ],
      log: false
    )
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
         %Message{} = message <- Repo.get(Message, id),
         {:ok, channel, _} <- text_channel(user, message.channel_id, :send_message),
         {:ok, changed?} <- Reactions.set(:channel, message.id, user.id, emoji, add?) do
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

  ## Pins (ADR 0023)

  @max_pins 5
  def max_pins, do: @max_pins

  @doc """
  Pins (`pin?` true) or unpins a channel message: moderators and the owner
  only, at most #{@max_pins} pinned per channel. Tells the community.
  """
  def pin(%User{} = user, message_id, pin?) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %Message{} = message <- Repo.get(Message, id),
         {:ok, channel, membership} <- text_channel(user, message.channel_id, :view),
         true <- Policy.can?(membership, :pin_message) || {:error, :forbidden},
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
    with {:ok, channel, _} <- text_channel(user, channel_id, :view) do
      {:ok, pinned(Message, :channel_id, channel.id)}
    end
  end

  @doc false
  # Shared with conversations: `field` names the channel or the conversation.
  def set_pin(schema, field, message, pin?) do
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
    with {:ok, _} <- Ecto.UUID.cast(message_id),
         %Message{} = message <- Repo.get(Message, message_id),
         {:ok, channel, membership} <- text_channel(user, message.channel_id, :view) do
      if message.author_id == user.id or Policy.can?(membership, :delete_any_message) do
        Nosilence.Attachments.delete_for(:message, message.id)
        Repo.delete!(message)

        Events.broadcast(channel.community_id, "message_deleted", %{
          id: message.id,
          channel_id: channel.id
        })

        :ok
      else
        {:error, :forbidden}
      end
    else
      {:error, :forbidden} -> {:error, :forbidden}
      _ -> {:error, :not_found}
    end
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
    |> Enum.map(fn %{content: content} = m ->
      m
      |> Map.drop([:content, :encryption, :key_version])
      |> Map.merge(content_payload(m))
    end)
  end

  @doc "Deletes every message the user wrote (account deletion, if they ask for it)."
  def delete_messages_by(%User{id: user_id}) do
    {count, _} = Repo.delete_all(from m in Message, where: m.author_id == ^user_id)
    count
  end

  @doc """
  The client-facing shape of a message, used by the API and the gateway.
  `reactions` come from `Nosilence.Reactions.summary/3`; live events leave them
  out (`nil`): the apps keep the reactions they have.
  """
  def to_payload(%Message{} = m, reactions \\ nil) do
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
      pinned: not is_nil(m.pinned_at),
      attachments: Nosilence.Attachments.to_payload(m.attachments),
      inserted_at: m.inserted_at
    })
  end

  @doc """
  A message's content for the apps: `text` while it is plain (conversations,
  until ADR 0030 reaches them), else the `ciphertext` (Base64) and the
  `key_version` it was sealed with, which only members' apps can open.
  """
  def content_payload(%{encryption: "none", content: content}), do: %{text: content}

  def content_payload(%{content: content, key_version: version}),
    do: %{ciphertext: Base.encode64(content), key_version: version}

  ## Replies (ADR 0021)

  @reply_snippet 120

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

  # One line in the app: the start of a plain text is enough; a ciphertext
  # goes whole, for the app to open.
  defp reply_content(%{encryption: "none", content: content}),
    do: %{text: String.slice(content, 0, @reply_snippet)}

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
         {:ok, _, _} <- text_channel(user, message.channel_id, :view) do
      {:ok, Reactions.reactors(:channel, message.id, emoji)}
    else
      _ -> {:error, :not_found}
    end
  end

  @doc "The author as messages show them: name and picture version."
  def author(%User{} = u), do: %{id: u.id, display_name: u.display_name, avatar: u.avatar_version}

  defp text_channel(user, channel_id, action) do
    case Communities.authorize_channel(user, channel_id, action) do
      {:ok, %{kind: "text"} = channel, membership} -> {:ok, channel, membership}
      {:ok, _voice, _} -> {:error, :not_found}
      error -> error
    end
  end

  defp page_query(channel_id, nil),
    do: {:ok, from(m in Message, where: m.channel_id == ^channel_id)}

  defp page_query(channel_id, before) do
    with {:ok, id} <- Ecto.UUID.cast(before),
         %Message{seq: seq} <-
           Repo.one(from m in Message, where: m.id == ^id and m.channel_id == ^channel_id) do
      {:ok, from(m in Message, where: m.channel_id == ^channel_id and m.seq < ^seq)}
    else
      _ -> {:error, {:invalid, "before"}}
    end
  end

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
      if String.valid?(value) and not Regex.match?(@forbidden, value),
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
