# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Gateway.UserChannel do
  @moduledoc """
  The user's own topic (`user:<id>`, only for that user).

  - Notifications (ADR 0014): it listens to every community the user belongs
    to and pushes `notify` for a message someone else wrote, with the names the
    notification shows. Communities or channels the user set to "nothing" (ADR
    0018) only send messages that mention them, for the mention count. The client
    decides whether to show a notification. Membership changes are followed.
  - Friends' status (ADR 0018): each connection is tracked on
    `friend_presence:<user id>`, a topic only the user's friends' connections
    follow, so the status reaches nobody else. Invisible people are not
    tracked. `friends_presence` sends everything on join, `friend_presence` one
    friend's change.
  - Online in every community: the connection is also tracked on each of the
    user's community topics, so they show online there while the app is open,
    whichever page they are on (before, only while that community's page was
    open). The community page's own entry adds the voice channel.
  - The inbox (ADR 0049): `inbox_new` when a channel message mentions the
    user or answers them, for its badge (group chats send their own from
    `Nosilence.Inbox.group_message_sent/2`).
  - Calls (ADR 0110): `calls` on join lists those going on in the user's
    conversations; `call_state`, `call_ring` and `call_ring_end` come from
    `Nosilence.Calls`.
  - Friends' activity (ADR 0047): which voice channel each friend is in, read
    from the presence of the communities the user shares with them, so it
    tells nothing the user could not see on those communities' pages.
    `friends_activity` sends everything (on join, when friends or communities
    change), `friend_activity` one friend's change.
  - The game being played (ADR 0117): the desktop app sends `playing` with
    the game's name (or null) once the user chose to show it; it goes into
    this connection's presence entries, so friends and fellow members see it
    as long as the app is open. Only the name, never stored.
  """
  use Phoenix.Channel

  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.{Communities, Events, NotificationSettings, Profiles, Repo, Social}
  alias Nosilence.Communities.{Channel, Community}
  alias NosilenceWeb.Gateway.{Pace, Presence}
  alias Phoenix.Socket.Broadcast

  intercept [
    "memberships_changed",
    "friends_changed",
    "notification_settings_changed"
  ]

  # The shortest time between two typing signals passed on for one conversation.
  @typing_gap_ms 1000

  # The longest game name kept, in characters.
  @game_name_max 100

  # How long a channel's notification level is kept before asking again.
  @level_ttl_ms 60_000

  @impl true
  def join("user:" <> user_id, _params, socket) do
    if user_id == socket.assigns.user.id and
         NosilenceWeb.Gateway.Socket.follow_session(socket) == :ok do
      send(self(), :after_join)

      {:ok,
       socket
       |> assign(communities: MapSet.new(), names: %{}, levels: %{}, friends: MapSet.new())
       |> assign(:blocked, MapSet.new())
       |> assign(profile: nil, idle: false, game: nil, tracked: MapSet.new(), activity: %{})
       |> follow()}
    else
      {:error, %{reason: "not_found"}}
    end
  end

  @impl true
  def handle_out("memberships_changed", _payload, socket),
    do: {:noreply, socket |> follow() |> push_activity()}

  # Friends or blocks changed: follow the friends, and know whom the user blocked.
  def handle_out("friends_changed", payload, socket) do
    push(socket, "friends_changed", payload)
    socket = assign(socket, :blocked, MapSet.new(Social.blocked_ids(socket.assigns.user.id)))
    {:noreply, socket |> follow_friends() |> push_activity()}
  end

  def handle_out("notification_settings_changed", payload, socket) do
    push(socket, "notification_settings_changed", payload)
    {:noreply, assign(socket, :levels, %{})}
  end

  # No input on this app for a while (or back again), as on community topics.
  @impl true
  def handle_in("activity", %{"idle" => idle}, socket) when is_boolean(idle),
    do: {:reply, :ok, sync_presence(assign(socket, :idle, idle))}

  # The game being played (ADR 0117), or null; the same name keeps its start.
  def handle_in("playing", %{"game" => game}, socket) when is_binary(game) or is_nil(game) do
    case game_name(game) do
      :error ->
        {:reply, {:error, %{reason: "invalid"}}, socket}

      nil ->
        {:reply, :ok, sync_presence(assign(socket, :game, nil))}

      name ->
        game =
          case socket.assigns.game do
            %{name: ^name} = same -> same
            _ -> %{name: name, since: DateTime.utc_now() |> DateTime.truncate(:second)}
          end

        {:reply, :ok, sync_presence(assign(socket, :game, game))}
    end
  end

  # Someone is typing in one of their conversations (ADR 0022): passed on to
  # the other members' own topics, never stored. Nothing while invisible, nor
  # where the user may not write; at most one signal a second per conversation.
  def handle_in("typing", %{"conversation_id" => id}, socket) when is_binary(id) do
    profile = socket.assigns.profile
    sent = socket.assigns[:typing_at] || %{}
    now = System.monotonic_time(:millisecond)

    cond do
      is_nil(profile) or profile.status == "invisible" ->
        {:reply, :ok, socket}

      now - Map.get(sent, id, now - @typing_gap_ms) < @typing_gap_ms ->
        {:reply, :ok, socket}

      true ->
        me = socket.assigns.user.id

        case Social.typing_targets(socket.assigns.user, id) do
          {:ok, members} ->
            for member <- members,
                member != me,
                do:
                  Events.to_user(member, "dm_typing", %{
                    conversation_id: id,
                    user_id: me,
                    display_name: profile.display_name
                  })

            {:reply, :ok, assign(socket, :typing_at, Map.put(sent, id, now))}

          _ ->
            {:reply, {:error, %{reason: "not_found"}}, socket}
        end
    end
  end

  def handle_in(_event, _payload, socket), do: {:reply, {:error, %{reason: "unknown"}}, socket}

  @impl true
  # The session was signed out (ADR 0058, 0189).
  def handle_info(%Phoenix.Socket.Broadcast{topic: "session:" <> _} = message, socket),
    do: NosilenceWeb.Gateway.Socket.end_session(socket, message)

  def handle_info(:after_join, socket) do
    user = Repo.get!(User, socket.assigns.user.id)
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Profiles.topic(user.id))
    # Now that this topic is heard, so a block in between is not missed.
    socket =
      socket
      |> assign(:profile, Profiles.presence_fields(user))
      |> assign(:blocked, MapSet.new(Social.blocked_ids(user.id)))

    # The calls going on in the user's conversations (ADR 0110).
    push(socket, "calls", %{calls: Nosilence.Calls.for_user(user.id)})
    {:noreply, socket |> show_presence() |> follow_friends() |> push_activity()}
  end

  def handle_info({:profile_changed, fields}, socket),
    do: {:noreply, show_presence(assign(socket, :profile, fields))}

  def handle_info(:presence_turn, socket),
    do: {:noreply, Pace.presence_turn(socket, &show_presence/1)}

  # A friend's connections changed: tell the app their status now.
  def handle_info(
        %Broadcast{topic: "friend_presence:" <> friend_id, event: "presence_diff"},
        socket
      ) do
    if MapSet.member?(socket.assigns.friends, friend_id),
      do: push(socket, "friend_presence", %{user_id: friend_id, metas: metas(friend_id)})

    {:noreply, socket}
  end

  # Someone's presence changed in one of the user's communities: the friends
  # whose voice channel there changed are told.
  def handle_info(
        %Broadcast{
          topic: "community:" <> community_id,
          event: "presence_diff",
          payload: diff
        },
        socket
      ) do
    if MapSet.member?(socket.assigns.communities, community_id) and
         concerns_friends?(socket, community_id, diff) do
      before = socket.assigns.activity
      {here, socket} = voice_activity(socket, community_id)

      after_ =
        Map.new(socket.assigns.friends, fn id ->
          others = Enum.reject(Map.get(before, id, []), &(&1.community_id == community_id))
          {id, Enum.sort_by(others ++ Map.get(here, id, []), & &1.channel_id)}
        end)
        |> Map.reject(fn {_, voice} -> voice == [] end)

      for id <- socket.assigns.friends,
          Map.get(before, id, []) != Map.get(after_, id, []),
          do: push(socket, "friend_activity", %{user_id: id, voice: Map.get(after_, id, [])})

      {:noreply, assign(socket, :activity, after_)}
    else
      {:noreply, socket}
    end
  end

  def handle_info(%Broadcast{event: "message_created", payload: message}, socket) do
    me = socket.assigns.user.id

    # Nothing from people the user blocked (ADR 0019). A webhook's post
    # (ADR 0123) comes from no one: it is told by the webhook's name.
    from = message.author || message[:webhook]

    if from && from.id != me && not MapSet.member?(socket.assigns.blocked, from.id) do
      {names, socket} = names(socket, message.channel_id)

      mentioned =
        me in (message[:mentions] || []) or
          (message[:mention] in ["everyone", "here"] and is_nil(message[:thread_id]))

      {level, socket} = level(socket, names, message.channel_id)
      thread = message[:thread_id]

      # A thread's replies (ADR 0040) reach only its followers, and the named.
      wanted =
        if thread,
          do: mentioned or (level != "none" and Nosilence.Threads.following?(me, thread)),
          else: level != "none" or mentioned

      # The inbox (ADR 0049): its badge counts this one.
      if names &&
           Nosilence.Inbox.concerns?(
             me,
             message,
             level,
             # Asked only when it matters: everyone/here in a thread.
             thread != nil and message[:mention] in ["everyone", "here"] and
               Nosilence.Threads.following?(me, thread)
           ),
         do: push(socket, "inbox_new", %{message_id: message.id})

      if names && wanted do
        # The content as it came: a ciphertext the app opens (ADR 0030).
        push(socket, "notify", %{
          message_id: message.id,
          seq: message.seq,
          community_id: names.community_id,
          community_name: names.community_name,
          channel_id: message.channel_id,
          thread_id: thread,
          channel_name: names.channel_name,
          channel_kind: names.channel_kind,
          # Nil for a webhook. The app compares it with who sealed it (ADR 0202).
          author_id: message[:author] && message.author.id,
          author_name: from[:display_name] || from[:name],
          text: message[:text],
          ciphertext: message[:ciphertext],
          key_version: message[:key_version],
          # Named, or everyone/here (ADR 0017); the app's mention count and
          # notifications use it (ADR 0018).
          mentioned: mentioned
        })
      end

      {:noreply, socket}
    else
      {:noreply, socket}
    end
  end

  def handle_info(%Broadcast{event: "member_removed", payload: %{user_id: id}}, socket)
      when id == socket.assigns.user.id,
      do: {:noreply, socket |> follow() |> push_activity()}

  def handle_info(%Broadcast{event: "community_deleted"}, socket),
    do: {:noreply, socket |> follow() |> push_activity()}

  # Deleted messages, whichever community is open: the app forgets what it kept
  # of them (ADR 0193).
  def handle_info(%Broadcast{event: "message_deleted", payload: %{id: id}}, socket),
    do: gone(socket, %{ids: [id]})

  def handle_info(%Broadcast{event: "messages_deleted", payload: %{ids: ids}}, socket),
    do: gone(socket, %{ids: ids})

  def handle_info(
        %Broadcast{event: "account_deleted", payload: %{user_id: id, messages_deleted: true}},
        socket
      ),
      do: gone(socket, %{author_id: id})

  # Edited, pinned, or emptied because its thread stays: an emptied one is as
  # gone as a deleted one (ADR 0215).
  def handle_info(%Broadcast{event: "message_updated", payload: message}, socket) do
    if message[:deleted] do
      gone(socket, %{ids: [message.id]})
    else
      push(socket, "message_changed", %{id: message.id, channel_id: message.channel_id})
      {:noreply, socket}
    end
  end

  # Renamed or deleted channels: look the names up again.
  def handle_info(%Broadcast{event: event}, socket)
      when event in ["channels_changed", "channel_created"] do
    # Home names channels of every community (ADR 0215).
    push(socket, "places_changed", %{})
    {:noreply, assign(socket, :names, %{})}
  end

  # Someone may have been offered a community, or not any more: whoever it is
  # about asks (ADR 0215).
  def handle_info(%Broadcast{event: "ownership_changed"}, socket) do
    push(socket, "offers_changed", %{})
    {:noreply, socket}
  end

  def handle_info(%Broadcast{}, socket), do: {:noreply, socket}

  defp gone(socket, what) do
    push(socket, "messages_gone", what)
    {:noreply, socket}
  end

  # Listen to exactly the communities the user belongs to now.
  defp follow(socket) do
    now =
      socket.assigns.user
      |> Communities.list_communities()
      |> MapSet.new(& &1.community.id)

    before = socket.assigns.communities

    for id <- MapSet.difference(before, now) do
      Phoenix.PubSub.unsubscribe(Nosilence.PubSub, Events.community_topic(id))
      # The app forgets what it kept of it, whichever page is open (ADR 0192).
      push(socket, "community_left", %{community_id: id})
    end

    for id <- MapSet.difference(now, before),
        do: Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.community_topic(id))

    socket = assign(socket, communities: now, names: %{})

    # Asked again once the new ones are heard: a removal between the question
    # and the subscription is not missed (ADR 0189).
    if MapSet.subset?(now, before), do: show_presence(socket), else: follow(socket)
  end

  # Follow exactly the user's friends' presence; on join (or when friends
  # change) send every friend's status, so friends that went away are cleared too.
  defp follow_friends(socket) do
    now = socket.assigns.user.id |> Social.friend_ids() |> MapSet.new()
    before = socket.assigns.friends

    for id <- MapSet.difference(before, now),
        do: Phoenix.PubSub.unsubscribe(Nosilence.PubSub, friend_topic(id))

    for id <- MapSet.difference(now, before),
        do: Phoenix.PubSub.subscribe(Nosilence.PubSub, friend_topic(id))

    presence =
      now
      |> Enum.map(&{&1, metas(&1)})
      |> Enum.reject(fn {_, metas} -> metas == [] end)
      |> Map.new()

    push(socket, "friends_presence", %{presence: presence})
    assign(socket, :friends, now)
  end

  defp friend_topic(user_id), do: "friend_presence:" <> user_id

  defp metas(user_id) do
    case Presence.get_by_key(friend_topic(user_id), user_id) do
      %{metas: metas} -> Enum.map(metas, &Map.delete(&1, :phx_ref))
      _ -> []
    end
  end

  # A change about a friend, or in a community where a friend is in voice
  # (someone joining them changes who is there).
  defp concerns_friends?(socket, community_id, diff) do
    keys = Map.keys(Map.get(diff, :joins, %{})) ++ Map.keys(Map.get(diff, :leaves, %{}))

    Enum.any?(keys, &MapSet.member?(socket.assigns.friends, &1)) or
      Enum.any?(socket.assigns.activity, fn {_, voice} ->
        Enum.any?(voice, &(&1.community_id == community_id))
      end)
  end

  # Every friend's voice channels in the communities the user shares with them.
  defp push_activity(socket) do
    {found, socket} =
      Enum.flat_map_reduce(socket.assigns.communities, socket, fn id, socket ->
        {here, socket} = voice_activity(socket, id)
        {Map.to_list(here), socket}
      end)

    activity =
      found
      |> Enum.group_by(&elem(&1, 0), &elem(&1, 1))
      |> Map.new(fn {id, lists} ->
        {id, lists |> Enum.concat() |> Enum.sort_by(& &1.channel_id)}
      end)

    push(socket, "friends_activity", %{activity: activity})
    assign(socket, :activity, activity)
  end

  # The user's friends in a voice channel of one community: friend id => the
  # channels (with the names and who else is there). Only channels with a
  # friend in them are looked up.
  defp voice_activity(socket, community_id) do
    friends = socket.assigns.friends

    channels =
      community_id
      |> Events.community_topic()
      |> Presence.list()
      |> Enum.flat_map(fn {user_id, %{metas: metas}} ->
        metas
        |> Enum.filter(& &1[:voice_channel_id])
        |> Enum.uniq_by(& &1.voice_channel_id)
        |> Enum.map(&{&1.voice_channel_id, user_id, &1})
      end)
      |> Enum.group_by(&elem(&1, 0), &Tuple.delete_at(&1, 0))
      |> Enum.filter(fn {_, people} ->
        Enum.any?(people, &MapSet.member?(friends, elem(&1, 0)))
      end)

    Enum.reduce(channels, {%{}, socket}, fn {channel_id, people}, {acc, socket} ->
      case names(socket, channel_id) do
        {nil, socket} ->
          {acc, socket}

        {names, socket} ->
          {add_voice(acc, community_id, channel_id, names, people, friends), socket}
      end
    end)
  end

  defp add_voice(acc, community_id, channel_id, names, people, friends) do
    for {user_id, meta} <- people, MapSet.member?(friends, user_id), reduce: acc do
      acc ->
        entry = %{
          community_id: community_id,
          community_name: names.community_name,
          channel_id: channel_id,
          channel_name: names.channel_name,
          live: meta[:screen_sharing] == true,
          people:
            people
            |> Enum.map(fn {id, m} ->
              %{id: id, display_name: m.display_name, avatar: m[:avatar], look: m[:look]}
            end)
            |> Enum.sort_by(&String.downcase(&1.display_name || ""))
        }

        Map.update(acc, user_id, [entry], &[entry | &1])
    end
  end

  # What the user's app changes, at a pace the others can follow (ADR 0191).
  defp sync_presence(socket), do: Pace.presence(socket, &show_presence/1)

  # This connection's entries: on the user's friend topic and on each of their
  # community topics. Tracked, updated, or left out (invisible, or a community
  # the user left).
  defp show_presence(%{assigns: %{profile: nil}} = socket), do: socket

  defp show_presence(%{assigns: %{profile: profile} = assigns} = socket) do
    user_id = assigns.user.id
    meta = Map.merge(profile, %{idle: assigns.idle, voice_channel_id: nil, game: assigns.game})

    wanted =
      if profile.status == "invisible",
        do: MapSet.new(),
        else:
          MapSet.new([
            friend_topic(user_id) | Enum.map(assigns.communities, &Events.community_topic/1)
          ])

    tracked = assigns.tracked

    for topic <- MapSet.difference(tracked, wanted), do: Presence.untrack(self(), topic, user_id)

    for topic <- MapSet.intersection(tracked, wanted),
        assigns[:shown] != meta,
        do: Presence.update(self(), topic, user_id, meta)

    for topic <- MapSet.difference(wanted, tracked),
        do: Presence.track(self(), topic, user_id, meta)

    assign(socket, tracked: wanted, shown: meta)
  end

  # A game's name as shown: trimmed, without control characters; empty is none.
  defp game_name(nil), do: nil

  defp game_name(text) do
    name = text |> String.replace(~r/[\p{Cc}\p{Cf}]/u, "") |> String.trim()

    cond do
      name == "" -> nil
      String.length(name) > @game_name_max -> :error
      true -> name
    end
  end

  # The notification level of a channel for this user, kept for a minute.
  defp level(socket, nil, _channel_id), do: {"all", socket}

  defp level(socket, names, channel_id) do
    now = System.monotonic_time(:millisecond)

    case socket.assigns.levels do
      %{^channel_id => {level, at}} when now - at < @level_ttl_ms ->
        {level, socket}

      levels ->
        level = NotificationSettings.level(socket.assigns.user.id, names.community_id, channel_id)
        {level, assign(socket, :levels, Map.put(levels, channel_id, {level, now}))}
    end
  end

  defp names(socket, channel_id) do
    case socket.assigns.names do
      %{^channel_id => names} ->
        {names, socket}

      cache ->
        names =
          Repo.one(
            from ch in Channel,
              join: c in Community,
              on: c.id == ch.community_id,
              where: ch.id == ^channel_id,
              select: %{
                community_id: c.id,
                community_name: c.name,
                channel_name: ch.name,
                channel_kind: ch.kind
              }
          )

        {names, assign(socket, :names, Map.put(cache, channel_id, names))}
    end
  end
end
