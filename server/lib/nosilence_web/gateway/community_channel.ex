# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Gateway.CommunityChannel do
  @moduledoc """
  One topic per community (`community:<id>`), for its members only.

  Delivers presence (online, which voice channel, profile picture and status)
  and `Nosilence.Events` (new and deleted messages, member changes). A member
  who is removed, or whose community is deleted, is disconnected from the topic
  at once. Who is speaking is never sent here: it stays inside the LiveKit room.

  Status (ADR 0017): the app reports idle with `activity`; profile changes come
  from `Nosilence.Profiles` on a server-only topic. Someone invisible is not in
  the presence at all, unless they are in a voice channel, where everyone hears
  them anyway: then they show as offline.

  "I'm here" (ADR 0178) is one per person: the connection that said it last
  holds it. The user's other connections hear about it on a server-only topic.
  """
  use Phoenix.Channel

  alias Nosilence.Accounts.User
  alias Nosilence.{Communities, Events, Profiles, RateLimit, Repo}
  alias NosilenceWeb.Gateway.{Pace, Presence, Ready}

  intercept ["member_removed", "community_deleted", "voice_left"]

  # The shortest time between two typing signals passed on for one channel.
  @typing_gap_ms 1000

  @impl true
  def join("community:" <> community_id, _params, socket) do
    with {:ok, membership} <- Communities.authorize(socket.assigns.user, community_id, :view),
         :ok <- NosilenceWeb.Gateway.Socket.follow_session(socket) do
      send(self(), :after_join)
      {:ok, assign(socket, :community_id, membership.community_id)}
    else
      _ -> {:error, %{reason: "not_found"}}
    end
  end

  @impl true
  # The session was signed out (ADR 0058, 0189).
  def handle_info(%Phoenix.Socket.Broadcast{topic: "session:" <> _} = message, socket),
    do: NosilenceWeb.Gateway.Socket.end_session(socket, message)

  # The topic is heard only from here on: someone removed since `join` asked
  # would have missed it, and stayed (ADR 0189).
  def handle_info(:after_join, socket) do
    case Communities.authorize(socket.assigns.user, socket.assigns.community_id, :view) do
      {:ok, _} -> after_join(socket)
      _ -> removed(socket)
    end
  end

  def handle_info({:profile_changed, fields}, socket),
    do: {:noreply, socket |> assign(:profile, fields) |> hide_ready() |> show_presence()}

  # "I'm here" ended (its time is up) or was ended on another of the user's
  # connections: `until` says which one, `:any` whichever this one holds.
  def handle_info({:ready_end, until}, socket) do
    if socket.assigns[:ready_until] && until in [:any, socket.assigns.ready_until],
      do: {:noreply, socket |> end_ready() |> sync_presence()},
      else: {:noreply, socket}
  end

  # Another of the user's connections holds it now.
  def handle_info({:ready_taken, until}, socket),
    do: {:noreply, socket |> end_ready(until) |> sync_presence()}

  def handle_info(:presence_turn, socket),
    do: {:noreply, Pace.presence_turn(socket, &show_presence/1)}

  @impl true
  def handle_in("voice_join", %{"channel_id" => channel_id}, socket) do
    case Communities.authorize_channel(socket.assigns.user, channel_id, :join_voice) do
      {:ok, %{kind: "voice", community_id: cid} = channel, _}
      when cid == socket.assigns.community_id ->
        {:reply, :ok, set_voice_channel(socket, channel.id)}

      _ ->
        {:reply, {:error, %{reason: "not_found"}}, socket}
    end
  end

  def handle_in("voice_leave", _payload, socket),
    do: {:reply, :ok, set_voice_channel(socket, nil)}

  # Sharing the screen in the voice channel (ADR 0026): shown to the community
  # as "LIVE" next to the user; only while in a voice channel.
  def handle_in("screen_share", %{"on" => on}, socket) when is_boolean(on) do
    if socket.assigns[:voice_channel_id],
      do: {:reply, :ok, sync_presence(assign(socket, :screen_sharing, on))},
      else: {:reply, {:error, %{reason: "not_in_voice"}}, socket}
  end

  # The microphone off, or the sound too (ADR 0082), and away (muted after a
  # while without a sign of the user, ADR 0134): shown next to the user in
  # the voice channel. Only while in a voice channel.
  def handle_in("voice_state", %{"muted" => muted, "deafened" => deafened} = payload, socket)
      when is_boolean(muted) and is_boolean(deafened) do
    away = Map.get(payload, "away", false)

    cond do
      not is_boolean(away) ->
        {:reply, {:error, %{reason: "invalid"}}, socket}

      socket.assigns[:voice_channel_id] ->
        {:reply, :ok, sync_presence(assign(socket, muted: muted, deafened: deafened, away: away))}

      true ->
        {:reply, {:error, %{reason: "not_in_voice"}}, socket}
    end
  end

  # Whose shared screen the user watches (or nil): shown to the call as the
  # stream's viewers (ADR 0026). Only while in a voice channel.
  def handle_in("screen_watch", %{"user_id" => id}, socket) when is_binary(id) or is_nil(id) do
    cond do
      is_nil(socket.assigns[:voice_channel_id]) ->
        {:reply, {:error, %{reason: "not_in_voice"}}, socket}

      is_binary(id) and Ecto.UUID.cast(id) == :error ->
        {:reply, {:error, %{reason: "invalid"}}, socket}

      true ->
        {:reply, :ok, sync_presence(assign(socket, :watching, id))}
    end
  end

  # No input on this app for a while (or back again).
  def handle_in("activity", %{"idle" => idle}, socket) when is_boolean(idle),
    do: {:reply, :ok, sync_presence(assign(socket, :idle, idle))}

  # "I'm here" (ADR 0178): the user would talk. `until` is given after a
  # reconnect, to go on for the time that was left. Not in a voice channel, and
  # not while invisible: it would show them.
  def handle_in("ready", %{"on" => true} = payload, socket) do
    user = socket.assigns.user

    with {:profile, %{status: status}} when status != "invisible" <-
           {:profile, socket.assigns[:profile]},
         {:voice, nil} <- {:voice, socket.assigns.voice_channel_id},
         {:ok, _} <- Communities.authorize(user, socket.assigns.community_id, :join_voice),
         :ok <- RateLimit.hit(:ready, user.id),
         %DateTime{} = ends <- Ready.until(payload["until"]) do
      until = DateTime.to_iso8601(ends)
      tell_others(socket, {:ready_taken, until})
      wait = max(DateTime.diff(ends, DateTime.utc_now(), :millisecond), 0)

      socket =
        socket
        |> end_ready(until)
        |> assign(
          ready_until: until,
          ready_timer: Process.send_after(self(), {:ready_end, until}, wait)
        )

      {:reply, {:ok, %{until: until}}, sync_presence(socket)}
    else
      {:profile, _} -> {:reply, {:error, %{reason: "invisible"}}, socket}
      {:voice, _} -> {:reply, {:error, %{reason: "in_voice"}}, socket}
      {:error, :rate_limited, _} -> {:reply, {:error, %{reason: "rate_limited"}}, socket}
      nil -> {:reply, {:error, %{reason: "over"}}, socket}
      _ -> {:reply, {:error, %{reason: "forbidden"}}, socket}
    end
  end

  # No longer here: the one that ends at `until`, whichever connection holds it.
  def handle_in("ready", %{"on" => false, "until" => until}, socket) when is_binary(until) do
    tell_others(socket, {:ready_end, until})
    {:noreply, socket} = handle_info({:ready_end, until}, socket)
    {:reply, :ok, socket}
  end

  # In a voice channel: invites those who said they are here to it (ADR 0178).
  def handle_in("ready_call", _payload, socket) do
    user = socket.assigns.user

    with channel_id when is_binary(channel_id) <- socket.assigns[:voice_channel_id],
         :ok <- RateLimit.hit(:voice_invite, user.id) do
      name = socket.assigns.profile.display_name
      Ready.call_over(user, name, socket.assigns.community_id, channel_id)
      {:reply, :ok, socket}
    else
      nil -> {:reply, {:error, %{reason: "not_in_voice"}}, socket}
      {:error, :rate_limited, _} -> {:reply, {:error, %{reason: "rate_limited"}}, socket}
    end
  end

  # Someone is typing in a text channel of this community (ADR 0022): passed on
  # to the others on the topic, never stored. Nothing while invisible; at most
  # one signal a second per channel.
  def handle_in("typing", %{"channel_id" => channel_id}, socket) when is_binary(channel_id) do
    profile = socket.assigns[:profile]
    sent = socket.assigns[:typing_at] || %{}
    now = System.monotonic_time(:millisecond)

    cond do
      is_nil(profile) or profile.status == "invisible" ->
        {:reply, :ok, socket}

      now - Map.get(sent, channel_id, now - @typing_gap_ms) < @typing_gap_ms ->
        {:reply, :ok, socket}

      true ->
        with {:ok, %{community_id: cid} = channel, membership}
             when cid == socket.assigns.community_id <-
               Communities.authorize_channel(socket.assigns.user, channel_id, :send_message),
             # Nobody types where they cannot write (ADR 0212).
             :ok <- Communities.may_write(channel, membership) do
          broadcast_from(socket, "typing", %{
            channel_id: channel_id,
            user_id: socket.assigns.user.id,
            display_name: profile.display_name
          })

          {:reply, :ok, assign(socket, :typing_at, Map.put(sent, channel_id, now))}
        else
          _ -> {:reply, {:error, %{reason: "not_found"}}, socket}
        end
    end
  end

  def handle_in(_event, _payload, socket), do: {:reply, {:error, %{reason: "unknown"}}, socket}

  @impl true
  def handle_out("member_removed", %{user_id: user_id} = payload, socket) do
    if user_id == socket.assigns.user.id do
      removed(socket)
    else
      push(socket, "member_removed", payload)
      {:noreply, socket}
    end
  end

  # LiveKit says this user left the voice room (ADR 0011): take them out of the
  # channel's voice presence. Server-side only; nothing is pushed.
  def handle_out("voice_left", %{user_id: user_id, channel_id: channel_id}, socket) do
    if user_id == socket.assigns.user.id and socket.assigns[:voice_channel_id] == channel_id,
      do: {:noreply, set_voice_channel(socket, nil)},
      else: {:noreply, socket}
  end

  def handle_out("community_deleted", _payload, socket), do: removed(socket)

  defp removed(socket) do
    push(socket, "removed", %{})
    {:stop, :normal, socket}
  end

  defp after_join(socket) do
    # The socket's copy of the user may be older than their last status change.
    user = Repo.get!(User, socket.assigns.user.id)
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Profiles.topic(user.id))
    Phoenix.PubSub.subscribe(Nosilence.PubSub, ready_topic(socket))
    push(socket, "presence_state", Presence.list(socket))

    socket =
      assign(socket,
        profile: Profiles.presence_fields(user),
        idle: false,
        voice_channel_id: nil,
        screen_sharing: false,
        watching: nil,
        muted: false,
        deafened: false,
        ready_until: nil,
        tracked: false
      )

    {:noreply, show_presence(socket)}
  end

  # Leaving (or changing) the voice channel also ends the screen share.
  # Entering one is what "I'm here" was for: it ends, on every connection.
  defp set_voice_channel(socket, channel_id) do
    if channel_id, do: tell_others(socket, {:ready_end, :any})

    socket
    |> then(&if(channel_id, do: end_ready(&1), else: &1))
    |> assign(
      voice_channel_id: channel_id,
      screen_sharing: false,
      watching: nil,
      muted: false,
      deafened: false
    )
    |> sync_presence()
  end

  defp ready_topic(socket),
    do: "ready:#{socket.assigns.community_id}:#{socket.assigns.user.id}"

  # To the user's other connections to this community, on the server only.
  defp tell_others(socket, message),
    do: Phoenix.PubSub.broadcast_from(Nosilence.PubSub, self(), ready_topic(socket), message)

  defp hide_ready(%{assigns: %{profile: %{status: "invisible"}}} = socket), do: end_ready(socket)
  defp hide_ready(socket), do: socket

  # The user's own apps are told which one ended, unless the same one goes on
  # (`goes_on`: said again after a reconnect, while the old connection still
  # looked alive). The presence is not synced here.
  defp end_ready(socket, goes_on \\ nil)

  defp end_ready(%{assigns: %{ready_until: until}} = socket, goes_on) when is_binary(until) do
    Process.cancel_timer(socket.assigns.ready_timer)

    if until != goes_on,
      do:
        Events.to_user(socket.assigns.user.id, "ready_ended", %{
          community_id: socket.assigns.community_id,
          until: until
        })

    assign(socket, :ready_until, nil)
  end

  defp end_ready(socket, _goes_on), do: socket

  # What the user's app changes, at a pace the others can follow (ADR 0191).
  # Joining, and changes of the profile (being invisible!), are shown at once.
  defp sync_presence(socket), do: Pace.presence(socket, &show_presence/1)

  # Puts this connection's entry in the presence in line with the assigns:
  # tracked, updated or left out (invisible and not in voice).
  defp show_presence(%{assigns: %{profile: profile} = assigns} = socket) do
    user_id = assigns.user.id
    invisible = profile.status == "invisible"
    visible = not invisible or assigns.voice_channel_id != nil
    sharing = assigns.voice_channel_id != nil and assigns[:screen_sharing] == true
    watching = if assigns.voice_channel_id, do: assigns[:watching]
    in_voice = assigns.voice_channel_id != nil
    muted = in_voice and assigns[:muted] == true
    deafened = in_voice and assigns[:deafened] == true
    away = in_voice and assigns[:away] == true

    meta =
      if invisible,
        do: %{
          display_name: profile.display_name,
          avatar: profile.avatar,
          look: profile.look,
          status: "offline",
          status_text: nil,
          status_expires_at: nil,
          idle: false,
          voice_channel_id: assigns.voice_channel_id,
          screen_sharing: sharing,
          watching: watching,
          muted: muted,
          deafened: deafened,
          away: away
        },
        else:
          Map.merge(profile, %{
            idle: assigns.idle,
            voice_channel_id: assigns.voice_channel_id,
            screen_sharing: sharing,
            watching: watching,
            muted: muted,
            deafened: deafened,
            away: away,
            ready_until: assigns[:ready_until]
          })

    cond do
      # Nothing new to anyone.
      visible and assigns.tracked and assigns[:shown] == meta ->
        socket

      visible and assigns.tracked ->
        {:ok, _} = Presence.update(socket, user_id, meta)
        assign(socket, :shown, meta)

      visible ->
        {:ok, _} = Presence.track(socket, user_id, meta)
        assign(socket, tracked: true, shown: meta)

      assigns.tracked ->
        :ok = Presence.untrack(socket, user_id)
        assign(socket, :tracked, false)

      true ->
        socket
    end
  end

  # Before :after_join ran (a very early voice_join): nothing to show yet.
  defp show_presence(socket), do: socket
end
