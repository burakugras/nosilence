# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Social do
  @moduledoc """
  People outside communities (ADR 0015): usernames, friends, blocking, and
  direct and group conversations.

  - Friend requests go by username or from a shared community's member list.
    The receiver chooses who may send them: everyone, or only people in their
    communities. At most 20 an hour per sender.
  - A direct conversation is possible with friends, and with people in a
    shared community unless they turned that off. Group conversations hold up
    to ten people; members add their own friends.
  - Blocking ends the friendship, refuses requests and direct messages both
    ways, and is never revealed: the blocked person sees the same refusal as
    for an unknown user.
  - Conversation messages are not end-to-end encrypted yet (decision 3A).

  Changes reach the people involved on their own topic (`Events.to_user/3`).
  """

  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.Communities.Membership
  alias Nosilence.{Accounts, Events, Messaging, Polls, Reactions, Repo}

  alias Nosilence.Social.{
    Block,
    Conversation,
    ConversationMember,
    ConversationMessage,
    Friendship
  }

  @max_group 10
  @unread_cap 100

  ## Username and privacy

  # How often a username may change (Burak, 2026-11-30): once a week. The
  # first choice is free; choosing the same name again changes nothing.
  @username_every_days 7

  @doc """
  Chooses or changes the username. A change is refused within a week of the
  last one: `{:error, {:username_too_soon, next_allowed_at}}`.
  """
  def set_username(%User{} = user, username) do
    changeset = User.username_changeset(user, %{username: username})
    # The user's other apps show it too (ADR 0195).
    save = fn cs -> cs |> Repo.update() |> Accounts.tell_apps() end
    new = Ecto.Changeset.get_change(changeset, :username)

    cond do
      is_nil(new) ->
        save.(changeset)

      is_nil(user.username) ->
        save.(changeset)

      (next = username_changeable_at(user)) && DateTime.compare(next, DateTime.utc_now()) == :gt ->
        {:error, {:username_too_soon, next}}

      true ->
        changeset
        |> Ecto.Changeset.put_change(:username_changed_at, DateTime.utc_now())
        |> save.()
    end
  end

  @doc "When the user may change their username again, or nil if they may now."
  def username_changeable_at(%User{username_changed_at: nil}), do: nil

  def username_changeable_at(%User{username_changed_at: at}) do
    next = DateTime.add(at, @username_every_days * 86_400)
    if DateTime.compare(next, DateTime.utc_now()) == :gt, do: next
  end

  def update_privacy(%User{} = user, attrs) do
    user |> User.privacy_changeset(attrs) |> Repo.update() |> Accounts.tell_apps()
  end

  ## Friends

  @doc """
  Sends a friend request to `target` (a username, or `{:id, user_id}` from a
  member list). If they had asked first, this accepts it. `{:ok, :requested |
  :accepted}` or `{:error, reason}`.
  """
  def request_friend(%User{} = user, target) do
    with %User{} = other <- find_user(target) || {:error, :cannot_request},
         true <- other.id != user.id || {:error, :cannot_request},
         # Blocked either way: the same answer as for an unknown user.
         false <- blocked_between?(user.id, other.id),
         :ok <- may_request(user, other),
         :ok <- request_allowed(user) do
      case in_turn(user.id, other.id, fn -> request_row(user.id, other.id) end) do
        :accepted ->
          notify_friends([user.id, other.id])
          {:ok, :accepted}

        :already_requested ->
          {:ok, :requested}

        {:error, _} = error ->
          error

        :requested ->
          notify_friends([user.id, other.id])
          # Who asked, for the other person's notification.
          Events.to_user(other.id, "friend_requested", %{
            from: %{id: user.id, display_name: user.display_name, username: user.username}
          })

          {:ok, :requested}
      end
    else
      true -> {:error, :cannot_request}
      {:error, _} = error -> error
    end
  end

  # What two people are to each other changes one request at a time (ADR 0189).
  defp in_turn(a_id, b_id, fun), do: Repo.in_turn(User, [a_id, b_id], fun)

  defp request_row(me, other) do
    case friendship(me, other) do
      %Friendship{status: "accepted"} ->
        {:error, :already_friends}

      %Friendship{status: "pending", requested_by_id: ^other} = f ->
        accept_row(f)
        :accepted

      %Friendship{} ->
        :already_requested

      nil ->
        # Asked again: they may have blocked the user just now.
        if blocked_between?(me, other) do
          {:error, :cannot_request}
        else
          {low, high} = order(me, other)

          Repo.insert!(%Friendship{
            user_low_id: low,
            user_high_id: high,
            requested_by_id: me,
            status: "pending"
          })

          :requested
        end
    end
  end

  @doc "Accepts a request `other_id` sent to the user."
  def accept_friend(%User{} = user, other_id) do
    with {:ok, other_id} <- Ecto.UUID.cast(other_id),
         :ok <- in_turn(user.id, other_id, fn -> accept_from(user.id, other_id) end) do
      notify_friends([user.id, other_id])
      :ok
    else
      _ -> {:error, :not_found}
    end
  end

  defp accept_from(me, other) do
    case friendship(me, other) do
      %Friendship{status: "pending", requested_by_id: ^other} = f ->
        accept_row(f)
        :ok

      _ ->
        {:error, :not_found}
    end
  end

  @doc "Declines or cancels a request, or ends a friendship."
  def remove_friend(%User{} = user, other_id) do
    with {:ok, other_id} <- Ecto.UUID.cast(other_id),
         %Friendship{} = f <- friendship(user.id, other_id),
         :ok <- Repo.remove(f) do
      notify_friends([user.id, other_id])
      :ok
    else
      _ -> {:error, :not_found}
    end
  end

  @doc "Friends, requests both ways and blocked people, for the friends page."
  def list_friends(%User{id: me}) do
    rows =
      Repo.all(
        from f in Friendship,
          join: u in User,
          on:
            u.id ==
              fragment(
                "CASE WHEN ? = ? THEN ? ELSE ? END",
                f.user_low_id,
                type(^me, Ecto.UUID),
                f.user_high_id,
                f.user_low_id
              ),
          where: f.user_low_id == ^me or f.user_high_id == ^me,
          order_by: [asc: u.display_name],
          select: {f.status, f.requested_by_id, u}
      )

    blocked =
      Repo.all(
        from b in Block,
          join: u in User,
          on: u.id == b.blocked_id,
          where: b.blocker_id == ^me,
          order_by: [asc: u.display_name],
          select: u
      )

    %{
      friends: for({"accepted", _, u} <- rows, do: person(u)),
      incoming: for({"pending", by, u} <- rows, by != me, do: person(u)),
      outgoing: for({"pending", ^me, u} <- rows, do: person(u)),
      blocked: Enum.map(blocked, &person/1)
    }
  end

  def friends?(a_id, b_id), do: match?(%Friendship{status: "accepted"}, friendship(a_id, b_id))

  @doc "Ids of the user's friends (accepted friendships)."
  def friend_ids(user_id) do
    Repo.all(
      from f in Friendship,
        where:
          f.status == "accepted" and (f.user_low_id == ^user_id or f.user_high_id == ^user_id),
        select:
          fragment(
            "CASE WHEN ? = ? THEN ? ELSE ? END",
            f.user_low_id,
            type(^user_id, Ecto.UUID),
            f.user_high_id,
            f.user_low_id
          )
    )
    |> Enum.map(&Ecto.UUID.cast!/1)
  end

  ## Blocking

  @doc "Blocks `other_id`: ends any friendship or request between them."
  def block(%User{} = user, other_id) do
    with {:ok, other_id} <- Ecto.UUID.cast(other_id),
         true <- other_id != user.id,
         %User{} <- Repo.get(User, other_id) do
      in_turn(user.id, other_id, fn ->
        Repo.insert!(%Block{blocker_id: user.id, blocked_id: other_id},
          on_conflict: :nothing,
          conflict_target: [:blocker_id, :blocked_id]
        )

        if f = friendship(user.id, other_id), do: Repo.remove(f)
      end)

      # Their call ends for the one who blocks, as if they hung up (ADR 0212).
      if c = Repo.get_by(Conversation, direct_key: direct_key([user.id, other_id])),
        do: Nosilence.Voice.leave_call(c.id, user.id)

      notify_friends([user.id, other_id])
      :ok
    else
      _ -> {:error, :not_found}
    end
  end

  def unblock(%User{} = user, other_id) do
    with {:ok, other_id} <- Ecto.UUID.cast(other_id) do
      Repo.delete_all(
        from b in Block, where: b.blocker_id == ^user.id and b.blocked_id == ^other_id
      )

      Events.to_user(user.id, "friends_changed", %{})
      :ok
    end
  end

  def blocked_between?(a_id, b_id) do
    Repo.exists?(
      from b in Block,
        where:
          (b.blocker_id == ^a_id and b.blocked_id == ^b_id) or
            (b.blocker_id == ^b_id and b.blocked_id == ^a_id)
    )
  end

  @doc "The user, their friends and everyone they have a conversation with: whose apps may show them."
  def acquaintances(user_id) do
    talking =
      Repo.all(
        from mine in ConversationMember,
          join: other in ConversationMember,
          on: other.conversation_id == mine.conversation_id,
          where: mine.user_id == ^user_id,
          distinct: true,
          select: other.user_id
      )

    Enum.uniq([user_id | friend_ids(user_id) ++ talking])
  end

  @doc "Ids of the people `user_id` blocked."
  def blocked_ids(user_id),
    do: Repo.all(from b in Block, where: b.blocker_id == ^user_id, select: b.blocked_id)

  @doc """
  Of `ids`, those who blocked `author_id`: their mention by that author is
  dropped without telling anyone (ADR 0019).
  """
  def blocking(ids, author_id) do
    Repo.all(
      from b in Block,
        where: b.blocked_id == ^author_id and b.blocker_id in ^ids,
        select: b.blocker_id
    )
  end

  ## Conversations

  @doc """
  The direct conversation with `other_id`, created on first use. Allowed with
  friends, and with people in a shared community who allow that.
  """
  def open_direct(%User{} = user, other_id) do
    with {:ok, other_id} <- Ecto.UUID.cast(other_id),
         %User{} = other <- Repo.get(User, other_id),
         true <- other.id != user.id do
      key = direct_key([user.id, other.id])

      # An existing conversation opens whenever the user may still write in it
      # (they may reply to someone who wrote to them); a new one needs the
      # usual permission.
      case Repo.get_by(Conversation, direct_key: key) do
        %Conversation{} = c ->
          with :ok <- may_still_write(user, c), do: {:ok, c}

        nil ->
          with :ok <- may_message(user, other),
               :ok <- may_create(user),
               do: {:ok, create_direct(key, [user.id, other.id])}
      end
    else
      {:error, _} = error -> error
      _ -> {:error, :cannot_message}
    end
  end

  # Both open it at once (or one of them twice): they get the same one.
  defp create_direct(key, [a, b] = ids) do
    made =
      in_turn(a, b, fn ->
        case Repo.get_by(Conversation, direct_key: key) do
          nil -> {:new, insert_conversation(%{kind: "direct", direct_key: key}, ids)}
          %Conversation{} = c -> {:there, c}
        end
      end)

    with {:new, c} <- made, do: conversation_changed(c.id, ids)
    elem(made, 1)
  end

  @doc "A group conversation with some of the user's friends (up to ten people in all)."
  def create_group(%User{} = user, member_ids, name \\ nil, params \\ %{}) do
    with {:ok, ids} <- cast_ids(member_ids),
         ids <- Enum.uniq(ids) -- [user.id],
         true <- length(ids) in 2..(@max_group - 1) || {:error, {:invalid, "members"}},
         true <- Enum.all?(ids, &friends?(user.id, &1)) || {:error, {:invalid, "members"}},
         {:ok, name} <- group_name(name) do
      Nosilence.Once.run(params, &made_before(user, &1), fn number ->
        with :ok <- may_create(user) do
          group = %{kind: "group", name: name, owner_id: user.id, client_id: number}
          {:ok, create_conversation(group, [user.id | ids])}
        end
      end)
    end
  end

  defp made_before(user, number) do
    with %Conversation{} = c <-
           Repo.get_by(Conversation, client_id: number, owner_id: user.id),
         do: {:ok, c}
  end

  @doc "Adds the user's friends to a group they are in."
  def add_members(%User{} = user, conversation_id, member_ids) do
    with {:ok, %Conversation{kind: "group"} = c} <- member_of(user, conversation_id),
         {:ok, ids} <- cast_ids(member_ids),
         {:ok, current, new} <-
           Repo.in_turn(Conversation, c.id, fn -> add_rows(user, c.id, ids) end) do
      conversation_changed(c.id, current ++ new)
      # A call going on there is theirs to join as well.
      Nosilence.Calls.members_added(c.id, new)
      # Members' apps give them the keys, history included (ADR 0031, Burak: A).
      for id <- new, do: Nosilence.GroupKeys.keys_needed({:conversation, c.id}, id)
      :ok
    else
      {:ok, %Conversation{}} -> {:error, :forbidden}
      {:error, _} = error -> error
    end
  end

  # In turn (ADR 0189): two people adding at once stay within the limit.
  defp add_rows(user, conversation_id, ids) do
    current = member_ids_of(conversation_id)
    new = Enum.uniq(ids) -- current

    cond do
      user.id not in current ->
        {:error, :not_found}

      new == [] or length(current) + length(new) > @max_group or
          not Enum.all?(new, &friends?(user.id, &1)) ->
        {:error, {:invalid, "members"}}

      true ->
        insert_members(conversation_id, new)
        {:ok, current, new}
    end
  end

  defp insert_members(conversation_id, ids) do
    now = DateTime.utc_now(:second)

    Repo.insert_all(
      ConversationMember,
      Enum.map(
        ids,
        &%{conversation_id: conversation_id, user_id: &1, inserted_at: now, updated_at: now}
      )
    )
  end

  @doc """
  Leaves a group, or (its owner) removes someone. The owner is who made it;
  when they leave, whoever has been in it longest (ADR 0212). Direct
  conversations cannot be left: each side simply stops writing.
  """
  def remove_member(%User{} = user, conversation_id, member_id) do
    with {:ok, %Conversation{kind: "group"} = c} <- member_of(user, conversation_id),
         {:ok, member_id} <- Ecto.UUID.cast(member_id),
         true <- (member_id == user.id or c.owner_id == user.id) || {:error, :forbidden},
         {:ok, before, left} <-
           Repo.in_turn(Conversation, c.id, fn -> remove_row(c, member_id) end) do
      # Out of the group: out of its call too (ADR 0110).
      Nosilence.Voice.leave_call(c.id, member_id)

      if left != [] do
        conversation_changed(c.id, before)
        # What follows goes with a new key they never get (ADR 0031).
        Nosilence.GroupKeys.rotation_needed({:conversation, c.id})
      end

      :ok
    else
      {:ok, %Conversation{}} -> {:error, :forbidden}
      {:error, _} = error -> error
      _ -> {:error, :not_found}
    end
  end

  # The last one out takes the group with them, also when two leave at once.
  defp remove_row(c, member_id) do
    before = member_ids_of(c.id)

    if member_id in before do
      Repo.delete_all(
        from m in ConversationMember,
          where: m.conversation_id == ^c.id and m.user_id == ^member_id
      )

      left = before -- [member_id]
      if left == [], do: Repo.remove(c), else: hand_on(c.id, left)
      {:ok, before, left}
    else
      {:error, :not_found}
    end
  end

  # A group always has an owner who is in it: someone has to be able to take
  # people out of it.
  defp hand_on(conversation_id, left) do
    longest =
      from m in ConversationMember,
        where: m.conversation_id == ^conversation_id,
        order_by: [m.inserted_at, m.user_id],
        limit: 1,
        select: m.user_id

    Repo.update_all(
      from(c in Conversation,
        where: c.id == ^conversation_id and (is_nil(c.owner_id) or c.owner_id not in ^left)
      ),
      set: [owner_id: Repo.one(longest)]
    )
  end

  @doc "Account deletion: the user leaves every group they are in (ADR 0031)."
  def leave_all_groups(%User{id: user_id} = user) do
    ids =
      Repo.all(
        from m in ConversationMember,
          join: c in assoc(m, :conversation),
          where: m.user_id == ^user_id and c.kind == "group",
          select: c.id
      )

    # Not found: taken out of it a moment ago.
    for id <- Enum.sort(ids), do: remove_member(user, id, user_id)
    :ok
  end

  @doc "The user's conversations with one other person, to look at after they are gone."
  def direct_conversation_ids(%User{id: user_id}) do
    Repo.all(
      from m in ConversationMember,
        join: c in assoc(m, :conversation),
        where: m.user_id == ^user_id and c.kind == "direct",
        select: c.id
    )
  end

  @doc """
  Deletes conversations nobody is in any more, with their messages and keys
  (ADR 0195): of `ids`, or all of them for the daily clean-up, which finds
  those whose two people left at the same moment. Returns how many.
  """
  def delete_deserted(ids \\ nil) do
    deserted =
      from c in Conversation,
        as: :c,
        where:
          not exists(from m in ConversationMember, where: m.conversation_id == parent_as(:c).id)

    query = if ids, do: where(deserted, [c], c.id in ^ids), else: deserted
    {count, _} = Repo.delete_all(query)
    count
  end

  def rename_group(%User{} = user, conversation_id, name) do
    with {:ok, %Conversation{kind: "group"} = c} <- member_of(user, conversation_id),
         {:ok, name} <- group_name(name) do
      c |> Ecto.Changeset.change(name: name) |> Repo.update!()
      conversation_changed(c.id, member_ids_of(c.id))
      :ok
    else
      {:ok, %Conversation{}} -> {:error, :forbidden}
      error -> error
    end
  end

  @doc """
  The user's conversations, most recent first, with the other members and how
  many messages from others they have not read (up to 100).
  """
  def list_conversations(%User{id: me}) do
    mine =
      Repo.all(
        from m in ConversationMember,
          join: c in assoc(m, :conversation),
          where: m.user_id == ^me,
          select: {c, m.last_read_seq}
      )

    ids = Enum.map(mine, fn {c, _} -> c.id end)
    members = members_by_conversation(ids)
    unread = unread_counts(ids, me)
    writable = writable(%User{id: me}, Enum.map(mine, &elem(&1, 0)))

    last =
      Map.new(
        Repo.all(
          from msg in ConversationMessage,
            where: msg.conversation_id in ^ids,
            group_by: msg.conversation_id,
            select: {msg.conversation_id, max(msg.inserted_at)}
        )
      )

    mine
    |> Enum.map(fn {c, _read_seq} ->
      %{
        id: c.id,
        kind: c.kind,
        name: c.name,
        owner_id: c.owner_id,
        members: Map.get(members, c.id, []),
        last_message_at: last[c.id],
        unread: Map.get(unread, c.id, 0),
        # The app closes the composer when the user cannot write here.
        can_write: MapSet.member?(writable, c.id),
        sort: last[c.id] || c.inserted_at
      }
    end)
    |> Enum.sort_by(& &1.sort, {:desc, DateTime})
    |> Enum.map(&Map.delete(&1, :sort))
  end

  ## Conversation messages

  def list_messages(%User{} = user, conversation_id, opts \\ %{}) do
    with {:ok, c} <- member_of(user, conversation_id),
         {:ok, page} <- Messaging.history(ConversationMessage, :conversation_id, c.id, opts) do
      messages = Messaging.with_reply_previews(page.messages, ConversationMessage)

      {:ok,
       Map.merge(page, %{
         messages: messages,
         read: read_position(c.id, user.id),
         reactions: Reactions.summary(:conversation, Enum.map(messages, & &1.id), user.id),
         poll_votes: Polls.summary(:conversation, messages, user.id)
       })}
    end
  end

  @doc """
  Sends an end-to-end encrypted message to a conversation (ADR 0031):
  `content` is the ciphertext sealed with the conversation's key; `params`
  holds its `"key_version"`, the blind index `"search_tokens"`, the
  `"mentions"` (user ids picked by the author's app, ADR 0017; people not in
  the conversation are dropped), the `"reply_to"` id and the `"attachments"` ids.
  """
  def send_message(%User{} = user, conversation_id, content, mentions \\ %{}) do
    with {:ok, c} <- member_of(user, conversation_id),
         do:
           Messaging.once(ConversationMessage, user, {:conversation_id, c.id}, mentions, fn ->
             send_new(user, c, content, mentions)
           end)
  end

  defp send_new(user, c, content, mentions) do
    with :ok <- may_still_write(user, c),
         {:ok, files} <- Nosilence.Attachments.prepare(user, mentions["attachments"], :refs),
         {:ok, sealed} <- Nosilence.GroupKeys.sealed({:conversation, c.id}, content, mentions),
         {:ok, ids} <- conversation_mentions(c.id, user.id, mentions),
         {:ok, original} <-
           Messaging.reply_target(ConversationMessage, :conversation_id, c.id, mentions),
         {:ok, poll} <- Polls.prepare(mentions),
         :ok <- group_post_place(c, poll),
         :ok <- message_allowed(user) do
      members = member_ids_of(c.id)
      ids = Messaging.notify_replied(ids, original, user, &(&1 in members))

      row =
        %ConversationMessage{
          conversation_id: c.id,
          author_id: user.id,
          client_id: mentions["client_id"],
          content: sealed.content,
          encryption: "conversation",
          key_version: sealed.key_version,
          search_tokens: sealed.search_tokens,
          mentions: ids,
          reply_to_id: original && original.id,
          attachments: files,
          poll: poll
        }

      with {:ok, message} <- Nosilence.Attachments.insert_with(row, files, :conversation_message) do
        message = message |> Map.put(:author, user) |> Messaging.with_reply_preview(original)
        tell_members(c.id, "dm_created", to_payload(message))
        Nosilence.Inbox.group_message_sent(c, message)
        Nosilence.Metrics.count("messages")
        advance_read(user.id, c.id, message)
        {:ok, message}
      end
    end
  end

  @doc """
  Whether the user may write in a conversation now: the check a scheduled
  message (ADR 0121) passes when set. `{:ok, conversation}`.
  """
  def writable_conversation(%User{} = user, conversation_id) do
    with {:ok, c} <- member_of(user, conversation_id),
         :ok <- may_still_write(user, c),
         do: {:ok, c}
  end

  def edit_message(%User{} = user, message_id, content, mentions \\ %{}) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %ConversationMessage{author_id: author} = m when author == user.id <-
           Repo.get(ConversationMessage, id),
         :ok <- Messaging.not_a_poll(m),
         true <- is_nil(m.call) || {:error, {:invalid, "call"}},
         {:ok, c} <- member_of(user, m.conversation_id),
         # New words are writing (ADR 0212): not past a block.
         :ok <- may_still_write(user, c),
         {:ok, sealed} <-
           Nosilence.GroupKeys.sealed({:conversation, c.id}, content, mentions),
         {:ok, ids} <- conversation_mentions(c.id, user.id, mentions),
         # Still a reply: whom it answers stays named.
         original = m.reply_to_id && Repo.get(ConversationMessage, m.reply_to_id),
         members = member_ids_of(c.id),
         ids = Messaging.notify_replied(ids, original, user, &(&1 in members)),
         {1, [m]} <- count_edit(m.id, sealed, ids) do
      m = Map.put(m, :author, user)
      tell_members(m.conversation_id, "dm_updated", to_payload(m))
      {:ok, m}
    else
      %ConversationMessage{} -> {:error, :forbidden}
      {0, []} -> {:error, :edit_limit}
      {:error, _} = error -> error
      _ -> {:error, :not_found}
    end
  end

  @doc "A conversation message's earlier versions (ADR 0122), for its author only."
  def edit_history(%User{} = user, message_id) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %ConversationMessage{} = m <- Repo.get(ConversationMessage, id),
         {:ok, _} <- member_of(user, m.conversation_id) do
      if m.author_id == user.id,
        do: {:ok, Nosilence.EditHistory.versions(:conversation_message_id, m.id)},
        else: {:error, :forbidden}
    else
      _ -> {:error, :not_found}
    end
  end

  @doc "Deletes the user's own message."
  def delete_message(%User{} = user, message_id) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %ConversationMessage{author_id: author} = m when author == user.id <-
           Repo.get(ConversationMessage, id) do
      Nosilence.Attachments.delete_for(:conversation_message, m.id)
      Repo.delete!(m)

      tell_members(m.conversation_id, "dm_deleted", %{
        id: m.id,
        conversation_id: m.conversation_id
      })

      :ok
    else
      %ConversationMessage{} -> {:error, :forbidden}
      _ -> {:error, :not_found}
    end
  end

  def mark_read(%User{} = user, conversation_id, message_id) do
    with {:ok, c} <- member_of(user, conversation_id),
         {:ok, id} <- Ecto.UUID.cast(message_id),
         %ConversationMessage{} = m <-
           Repo.one(
             from m in ConversationMessage, where: m.id == ^id and m.conversation_id == ^c.id
           ) do
      advance_read(user.id, c.id, m)
      :ok
    else
      {:error, _} = error -> error
      _ -> {:error, :not_found}
    end
  end

  @doc """
  Adds (`add?` true) or removes the user's reaction on a conversation message
  and tells the members. Writing rules apply (a blocked direct conversation
  takes no reactions either).
  """
  def react(%User{} = user, message_id, emoji, add?) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %ConversationMessage{} = m <- Repo.get(ConversationMessage, id),
         {:ok, c} <- member_of(user, m.conversation_id),
         :ok <- may_still_write(user, c),
         {:ok, changed?} <- Reactions.set(:conversation, m.id, user.id, emoji, add?) do
      if changed? do
        tell_members(c.id, "dm_reaction_changed", %{
          message_id: m.id,
          conversation_id: c.id,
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

  @doc """
  Sets the user's choices on a conversation message's poll (ADR 0039) and
  tells the members. Writing rules apply, as for reactions.
  """
  def vote(%User{} = user, message_id, choices) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %ConversationMessage{} = m <- Repo.get(ConversationMessage, id),
         {:ok, c} <- member_of(user, m.conversation_id),
         :ok <- may_still_write(user, c),
         :ok <- Messaging.vote_allowed(user),
         {:ok, _} <-
           Polls.vote(:conversation, m, user.id, choices, fn totals ->
             tell_members(
               c.id,
               "dm_poll_changed",
               Map.merge(totals, %{
                 message_id: m.id,
                 conversation_id: c.id,
                 user_id: user.id,
                 choices: Enum.sort(Enum.uniq(choices)),
                 ended_at: nil
               })
             )
           end) do
      if choices != [], do: Nosilence.Inbox.group_joined(m, user.id)
      :ok
    else
      {:error, _} = error -> error
      {:error, _, _, _} = error -> error
      _ -> {:error, :not_found}
    end
  end

  # Group posts (ADR 0118) are for group chats; a direct one has its two people.
  defp group_post_place(%Conversation{kind: "direct"}, poll) when is_map(poll),
    do: if(Polls.group?(poll), do: {:error, {:invalid, "poll"}}, else: :ok)

  defp group_post_place(_conversation, _poll), do: :ok

  @doc "Ends a conversation message's poll early: its author only."
  def end_poll(%User{} = user, message_id) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %ConversationMessage{author_id: author} = m when author == user.id <-
           Repo.get(ConversationMessage, id),
         {:ok, c} <- member_of(user, m.conversation_id),
         {:ok, poll} <- Polls.finish(m) do
      tell_members(c.id, "dm_poll_changed", %{
        message_id: m.id,
        conversation_id: c.id,
        ended_at: poll["ended_at"]
      })

      :ok
    else
      %ConversationMessage{} -> {:error, :forbidden}
      {:error, _} = error -> error
      _ -> {:error, :not_found}
    end
  end

  @doc "Who picked `option` on a conversation message's poll."
  def poll_voters(%User{} = user, message_id, option) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %ConversationMessage{} = m <- Repo.get(ConversationMessage, id),
         {:ok, _} <- member_of(user, m.conversation_id),
         {option, ""} <- Integer.parse(to_string(option)) do
      {:ok, Polls.voters(:conversation, m.id, option)}
    else
      {:error, _} = error -> error
      _ -> {:error, :not_found}
    end
  end

  @doc """
  Pins (`pin?` true) or unpins a conversation message (ADR 0023): any member
  who may write there, at most `Messaging.max_pins/0` per conversation.
  """
  def pin(%User{} = user, message_id, pin?) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %ConversationMessage{} = m <- Repo.get(ConversationMessage, id),
         {:ok, c} <- member_of(user, m.conversation_id),
         :ok <- may_still_write(user, c),
         {:ok, m, changed?} <- Messaging.set_pin(ConversationMessage, :conversation_id, m, pin?) do
      if changed? do
        m = Repo.preload(m, :author)
        tell_each_member(c.id, "dm_updated", &to_payload(m, nil, nil, &1))
      end

      :ok
    else
      {:error, _} = error -> error
      _ -> {:error, :not_found}
    end
  end

  @doc "The pinned messages of a conversation, the latest pinned first."
  def list_pinned(%User{} = user, conversation_id) do
    with {:ok, c} <- member_of(user, conversation_id),
         do: {:ok, Messaging.pinned(ConversationMessage, :conversation_id, c.id)}
  end

  @doc "A page of a conversation's messages that carry files, as `Messaging.list_with_files/3`."
  def list_with_files(%User{} = user, conversation_id, opts \\ %{}) do
    with {:ok, c} <- member_of(user, conversation_id),
         do: Messaging.with_files(ConversationMessage, :conversation_id, c.id, opts)
  end

  @doc "The client-facing shape of a conversation message (`reactions` as in `Messaging.to_payload/2`)."
  def to_payload(
        %ConversationMessage{} = m,
        reactions \\ nil,
        poll_votes \\ nil,
        viewer_id \\ nil
      ) do
    m
    |> Messaging.content_payload()
    |> Map.merge(%{
      id: m.id,
      seq: m.seq,
      conversation_id: m.conversation_id,
      edited_at: m.edited_at,
      edits_left: Messaging.max_edits() - m.edit_count,
      author: m.author && Messaging.author(m.author),
      mentions: m.mentions,
      reply_to: Messaging.to_payload_reply(m),
      reactions: reactions,
      poll: m.poll,
      poll_votes: poll_votes,
      call: call_payload(m.call, viewer_id),
      pinned: not is_nil(m.pinned_at),
      attachments: Nosilence.Attachments.to_payload(m.attachments),
      inserted_at: m.inserted_at
    })
  end

  defp conversation_mentions(conversation_id, author_id, params) when is_map(params) do
    with {:ok, ids} <- Messaging.mention_ids(params["mentions"]) do
      members = member_ids_of(conversation_id)
      ids = Enum.filter(ids, &(&1 in members))
      blocking = blocking(ids, author_id)
      {:ok, Enum.reject(ids, &(&1 in blocking))}
    end
  end

  defp conversation_mentions(_conversation_id, _author_id, _params), do: {:ok, []}

  ## Account data (Nosilence.Privacy)

  @doc "Every conversation message the user wrote, for their data export."
  def messages_by(%User{id: user_id}) do
    Repo.all(
      from m in ConversationMessage,
        where: m.author_id == ^user_id,
        order_by: m.inserted_at,
        select: %{
          conversation_id: m.conversation_id,
          content: m.content,
          key_version: m.key_version,
          sent_at: m.inserted_at
        }
    )
    # Encrypted (ADR 0031): the ciphertext, Base64, as the apps receive it.
    |> Enum.map(fn m ->
      m |> Map.drop([:content, :key_version]) |> Map.merge(Messaging.content_payload(m))
    end)
  end

  def delete_messages_by(%User{id: user_id}) do
    {count, _} = Repo.delete_all(from m in ConversationMessage, where: m.author_id == ^user_id)
    count
  end

  ## Internals

  defp find_user({:id, id}) do
    case Ecto.UUID.cast(id) do
      {:ok, id} -> Repo.get(User, id)
      :error -> nil
    end
  end

  defp find_user(username) when is_binary(username) do
    name = username |> String.trim() |> String.trim_leading("@") |> String.downcase()
    if name != "", do: Repo.get_by(User, username: name)
  end

  defp find_user(_), do: nil

  # The receiver's choice: everyone, or only people in their communities.
  defp may_request(%User{} = user, %User{friend_requests_from: "communities"} = other) do
    if share_community?(user.id, other.id), do: :ok, else: {:error, :cannot_request}
  end

  defp may_request(_user, _other), do: :ok

  defp request_allowed(user) do
    case Nosilence.RateLimit.hit(:friend_request, user.id) do
      :ok -> :ok
      {:error, :rate_limited, _ms} -> {:error, :too_many_requests}
    end
  end

  defp may_create(user) do
    with {:error, :rate_limited, ms} <-
           Nosilence.RateLimit.hit(:conversation_create, user.id),
         do: {:error, :rate_limited, :conversation_create, ms}
  end

  defp may_message(%User{} = user, %User{} = other) do
    cond do
      blocked_between?(user.id, other.id) -> {:error, :cannot_message}
      friends?(user.id, other.id) -> :ok
      other.community_members_can_message and share_community?(user.id, other.id) -> :ok
      true -> {:error, :cannot_message}
    end
  end

  # A direct conversation stays only as long as messaging is allowed (blocked,
  # unfriended outside shared communities): the history stays readable.
  # Writing to someone welcomes their reply (Burak, ADR 0015 amendment): once
  # the other person has written here, the user may answer whatever the other's
  # privacy setting says. A block always wins.
  defp may_still_write(user, %Conversation{} = c) do
    if MapSet.member?(writable(user, [c]), c.id), do: :ok, else: {:error, :cannot_message}
  end

  # Of `conversations`, the ids of those the user may write in: any number is
  # asked for at once, as the list of them is loaded after every message.
  defp writable(%User{id: me}, conversations) do
    {direct, groups} = Enum.split_with(conversations, &(&1.kind == "direct"))
    others = others_in(Enum.map(direct, & &1.id), me)
    blocked = MapSet.new(blocked_either_way(me))

    open =
      for {id, other} <- others, not MapSet.member?(blocked, other), into: %{}, do: {id, other}

    wrote = wrote_in(open)
    rest = Map.drop(open, MapSet.to_list(wrote))
    welcome = welcomed_by(me, rest |> Map.values() |> Enum.uniq())
    allowed = for {id, other} <- rest, MapSet.member?(welcome, other), do: id

    groups |> MapSet.new(& &1.id) |> MapSet.union(wrote) |> MapSet.union(MapSet.new(allowed))
  end

  # Whom each direct conversation is with; one whose other person is gone is left out.
  defp others_in([], _me), do: %{}

  defp others_in(ids, me) do
    Map.new(
      Repo.all(
        from m in ConversationMember,
          where: m.conversation_id in ^ids and m.user_id != ^me,
          select: {m.conversation_id, m.user_id}
      )
    )
  end

  defp blocked_either_way(me) do
    Repo.all(
      from b in Block,
        where: b.blocker_id == ^me or b.blocked_id == ^me,
        select: {b.blocker_id, b.blocked_id}
    )
    |> Enum.map(fn {a, b} -> if a == me, do: b, else: a end)
  end

  # Where the other person has written: asked by person and place, with an index.
  defp wrote_in(others) when others == %{}, do: MapSet.new()

  defp wrote_in(others) do
    from(cm in ConversationMember,
      as: :member,
      where: cm.conversation_id in ^Map.keys(others) and cm.user_id in ^Map.values(others),
      where:
        exists(
          from m in ConversationMessage,
            where:
              m.conversation_id == parent_as(:member).conversation_id and
                m.author_id == parent_as(:member).user_id
        ),
      select: cm.conversation_id
    )
    |> Repo.all()
    |> MapSet.new()
  end

  # Of `ids`, those who take messages from the user: friends, and members of a
  # community of theirs who allow it (as `may_message/2`; blocks are seen to).
  defp welcomed_by(_me, []), do: MapSet.new()

  defp welcomed_by(me, ids) do
    shared =
      Repo.all(
        from u in User,
          join: theirs in Membership,
          on: theirs.user_id == u.id,
          join: mine in Membership,
          on: mine.community_id == theirs.community_id and mine.user_id == ^me,
          where: u.id in ^ids and u.community_members_can_message,
          distinct: true,
          select: u.id
      )

    MapSet.new(friend_ids(me) ++ shared)
  end

  defp message_allowed(user) do
    case Nosilence.RateLimit.hit(:message, user.id) do
      :ok -> :ok
      {:error, :rate_limited, ms} -> {:error, :sending_too_fast, ms}
    end
  end

  def share_community?(a_id, b_id) do
    Repo.exists?(
      from m1 in Membership,
        join: m2 in Membership,
        on: m2.community_id == m1.community_id,
        where: m1.user_id == ^a_id and m2.user_id == ^b_id
    )
  end

  @doc """
  Who should hear that the user is typing in a conversation: its members, if
  the user may write there (ADR 0022). `{:ok, member_ids}` or an error.
  """
  def typing_targets(%User{} = user, conversation_id) do
    with {:ok, c} <- member_of(user, conversation_id),
         :ok <- may_still_write(user, c),
         do: {:ok, member_ids_of(c.id)}
  end

  ## Calls (ADR 0110)

  @doc """
  Whom a call the user starts in the conversation rings, and its people:
  `{:ok, %{kind, member_ids, ring_ids}}`. Only where the user may write (a
  block between the two people of a direct conversation stops it); in a group,
  members who blocked the user are not rung.
  """
  def call_targets(%User{} = user, conversation_id) do
    with {:ok, c} <- member_of(user, conversation_id),
         :ok <- may_still_write(user, c) do
      members = member_ids_of(c.id)
      others = members -- [user.id]

      {:ok,
       %{
         id: c.id,
         kind: c.kind,
         member_ids: members,
         ring_ids: others -- blocking(others, user.id)
       }}
    end
  end

  @doc """
  The line a call leaves in its conversation (ADR 0110), told to its members
  like a message. `author_id` started the call; `missed` when nobody joined;
  `joined_ids` were in it (ADR 0112): for the others it is a missed call in
  their inbox.
  """
  def record_call(
        conversation_id,
        author_id,
        duration_s,
        missed,
        joined_ids \\ [],
        declined_ids \\ []
      ) do
    if Repo.get(Conversation, conversation_id) do
      message =
        Repo.insert!(%ConversationMessage{
          conversation_id: conversation_id,
          author_id: author_id,
          content: <<>>,
          encryption: "call",
          call: %{
            "duration_s" => duration_s,
            "missed" => missed,
            "joined_ids" => joined_ids,
            "declined_ids" => declined_ids
          }
        })
        |> Repo.preload(:author)

      tell_each_member(conversation_id, "dm_created", &to_payload(message, nil, nil, &1))
      Nosilence.Inbox.call_recorded(message)
      {:ok, message}
    end
  end

  @doc "True if the user is in the conversation."
  def member?(%User{} = user, conversation_id),
    do: match?({:ok, _}, member_of(user, conversation_id))

  @doc "Who put `emoji` on a conversation message (as `Messaging.reactors/3`)."
  def reactors(%User{} = user, message_id, emoji) do
    with {:ok, id} <- Ecto.UUID.cast(message_id),
         %ConversationMessage{} = m <- Repo.get(ConversationMessage, id),
         {:ok, _} <- member_of(user, m.conversation_id) do
      {:ok, Reactions.reactors(:conversation, m.id, emoji)}
    else
      _ -> {:error, :not_found}
    end
  end

  @doc "True if the two people are in a conversation together."
  def share_conversation?(a_id, b_id) do
    Repo.exists?(
      from m1 in ConversationMember,
        join: m2 in ConversationMember,
        on: m2.conversation_id == m1.conversation_id,
        where: m1.user_id == ^a_id and m2.user_id == ^b_id
    )
  end

  defp friendship(a_id, b_id) do
    {low, high} = order(a_id, b_id)
    Repo.get_by(Friendship, user_low_id: low, user_high_id: high)
  end

  defp accept_row(f), do: f |> Ecto.Changeset.change(status: "accepted") |> Repo.update!()

  # What a direct conversation is found by: its two people, in one order.
  defp direct_key([a, b]) do
    {low, high} = order(a, b)
    "#{low}:#{high}"
  end

  defp order(a, b) when a < b, do: {a, b}
  defp order(a, b), do: {b, a}

  defp notify_friends(user_ids),
    do: Enum.each(user_ids, &Events.to_user(&1, "friends_changed", %{}))

  defp person(%User{} = u),
    do: %{
      id: u.id,
      display_name: u.display_name,
      username: u.username,
      avatar: u.avatar_version,
      look: u.look
    }

  defp member_of(%User{id: me}, conversation_id) do
    with {:ok, id} <- Ecto.UUID.cast(conversation_id),
         %Conversation{} = c <-
           Repo.one(
             from c in Conversation,
               join: m in assoc(c, :members),
               where: c.id == ^id and m.user_id == ^me
           ) do
      {:ok, c}
    else
      _ -> {:error, :not_found}
    end
  end

  defp member_ids_of(conversation_id),
    do:
      Repo.all(
        from m in ConversationMember,
          where: m.conversation_id == ^conversation_id,
          select: m.user_id
      )

  defp members_by_conversation(ids) do
    Repo.all(
      from m in ConversationMember,
        join: u in assoc(m, :user),
        where: m.conversation_id in ^ids,
        order_by: [asc: u.display_name],
        select: {m.conversation_id, u}
    )
    |> Enum.group_by(&elem(&1, 0), &person(elem(&1, 1)))
  end

  defp create_conversation(attrs, member_ids) do
    {:ok, c} = Repo.transaction(fn -> insert_conversation(attrs, member_ids) end)
    conversation_changed(c.id, member_ids)
    c
  end

  defp insert_conversation(attrs, member_ids) do
    c = Repo.insert!(struct(Conversation, attrs))
    insert_members(c.id, member_ids)
    c
  end

  # Everyone who was or is in it reloads the conversation list.
  defp conversation_changed(id, user_ids),
    do: Enum.each(user_ids, &Events.to_user(&1, "conversation_changed", %{id: id}))

  defp tell_members(conversation_id, event, payload),
    do: Enum.each(member_ids_of(conversation_id), &Events.to_user(&1, event, payload))

  # Each member gets their own payload (a call's line says whether they declined it).
  defp tell_each_member(conversation_id, event, payload_for),
    do: Enum.each(member_ids_of(conversation_id), &Events.to_user(&1, event, payload_for.(&1)))

  # Who declined a call stays on the server (ADR 0130): the caller is not
  # told. Each person learns only whether they themselves declined it.
  defp call_payload(nil, _viewer_id), do: nil

  defp call_payload(call, viewer_id) do
    {declined, call} = Map.pop(call, "declined_ids", [])
    if viewer_id && viewer_id in declined, do: Map.put(call, "declined", true), else: call
  end

  defp group_name(name) do
    with :error <- Nosilence.Words.optional(name, 50), do: {:error, {:invalid, "name"}}
  end

  defp cast_ids(ids) when is_list(ids) do
    Enum.reduce_while(ids, {:ok, []}, fn id, {:ok, acc} ->
      case Ecto.UUID.cast(id) do
        {:ok, uuid} -> {:cont, {:ok, [uuid | acc]}}
        :error -> {:halt, {:error, {:invalid, "members"}}}
      end
    end)
    |> case do
      {:ok, list} -> {:ok, Enum.reverse(list)}
      error -> error
    end
  end

  defp cast_ids(_), do: {:error, {:invalid, "members"}}

  # Locked while it changes; the version it had goes into the edit history (ADR 0122).
  defp count_edit(id, sealed, mentions) do
    Nosilence.EditHistory.edit(
      ConversationMessage,
      :conversation_message_id,
      id,
      Messaging.max_edits(),
      content: sealed.content,
      key_version: sealed.key_version,
      search_tokens: sealed.search_tokens,
      mentions: mentions
    )
  end

  defp advance_read(user_id, conversation_id, %ConversationMessage{id: id, seq: seq}) do
    {moved, _} =
      Repo.update_all(
        from(m in ConversationMember,
          where:
            m.conversation_id == ^conversation_id and m.user_id == ^user_id and
              (is_nil(m.last_read_seq) or m.last_read_seq < ^seq)
        ),
        set: [last_read_message_id: id, last_read_seq: seq]
      )

    # The user's other apps count it as read too (ADR 0195).
    if moved > 0,
      do:
        Events.to_user(user_id, "conversation_read", %{conversation_id: conversation_id, seq: seq})
  end

  defp read_position(conversation_id, user_id) do
    Repo.one(
      from m in ConversationMember,
        where:
          m.conversation_id == ^conversation_id and m.user_id == ^user_id and
            not is_nil(m.last_read_seq),
        select: %{message_id: m.last_read_message_id, seq: m.last_read_seq}
    )
  end

  # Messages from others after the user's read position, per conversation, up
  # to 100: one query for all of them (ADR 0060).
  defp unread_counts(conversation_ids, user_id) do
    Messaging.count_each(
      conversation_ids,
      from(m in ConversationMessage,
        join: me in ConversationMember,
        on: me.conversation_id == m.conversation_id and me.user_id == ^user_id,
        where:
          m.conversation_id == parent_as(:each).id and m.author_id != ^user_id and
            (is_nil(me.last_read_seq) or m.seq > me.last_read_seq),
        select: %{id: m.id, seq: m.seq},
        limit: @unread_cap
      )
    )
  end
end
