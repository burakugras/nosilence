# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Gateway.VoiceChannel do
  @moduledoc """
  `voice:<channel_id>`: carries one device's MLS messages for a voice channel to
  and from `Nosilence.Voice.Group`. Members of the channel's community only.
  The bytes are opaque here: the server orders them but cannot read them.

  A member who is removed, or whose community is deleted, is disconnected at
  once, which makes the group remove them and change the key.

  `call:<conversation_id>` does the same for the call in a conversation (ADR
  0110), for its members while the call goes on; holding it is being in the
  call (`Nosilence.Calls`), and `state` tells the others the device's
  microphone, sound and screen. Leaving the group ends it at once.

  Both processes behind it are watched (ADR 0201): without the group's, the
  device starts over with fresh keys; the calls' own is told of the call again.
  """
  use Phoenix.Channel

  alias Nosilence.{Communities, Events}
  alias Nosilence.Voice.Group

  # Limits for opaque MLS messages (bytes, before base64). A group of 8 needs far less.
  @max_key_package 4_096
  @max_message 65_536

  @impl true
  def join("voice:" <> channel_id, %{"key_package" => key_package}, socket) do
    user = socket.assigns.user

    with {:ok, %{kind: "voice"} = channel, _} <-
           Communities.authorize_channel(user, channel_id, :join_voice),
         {:ok, key_package} <- decode(key_package, @max_key_package),
         :ok <- NosilenceWeb.Gateway.Socket.follow_session(socket),
         :ok <-
           Phoenix.PubSub.subscribe(
             Nosilence.PubSub,
             Events.community_topic(channel.community_id)
           ),
         # Asked again now that a removal is heard (ADR 0189).
         {:ok, _, _} <- Communities.authorize_channel(user, channel_id, :join_voice),
         {action, group_id} when is_binary(group_id) <-
           Group.join(channel.id, user.id, self(), key_package),
         group when is_reference(group) <- Group.monitor(channel.id) do
      # Time in voice, for the owner's statistics (ADR 0132).
      session = Nosilence.CommunityStats.voice_started(channel, user.id)

      socket =
        socket
        |> assign(:voice_channel_id, channel.id)
        |> assign(:group, group)
        |> assign(:voice_session, session)

      {:ok, %{action: Atom.to_string(action), group_id: Base.encode64(group_id)}, socket}
    else
      _ -> {:error, %{reason: "not_found"}}
    end
  end

  def join("call:" <> conversation_id, %{"key_package" => key_package}, socket) do
    user = socket.assigns.user

    # Those who may call there (ADR 0212): members, and no block between the two.
    with {:ok, %{id: id}} <- Nosilence.Social.call_targets(user, conversation_id),
         {:ok, key_package} <- decode(key_package, @max_key_package),
         :ok <- NosilenceWeb.Gateway.Socket.follow_session(socket),
         :ok <- Nosilence.Calls.connect(id, user.id, self()),
         # Asked again now that a removal is heard (ADR 0189).
         {:ok, _} <- Nosilence.Social.call_targets(user, id),
         {action, group_id} when is_binary(group_id) <-
           Group.join(id, user.id, self(), key_package),
         group when is_reference(group) <- Group.monitor(id),
         %{} = beginning <- Nosilence.Calls.beginning(id) do
      socket =
        socket
        |> assign(:voice_channel_id, id)
        |> assign(:group, group)
        |> assign(:call_id, id)
        |> assign(:call, %{beginning: beginning, meta: nil})
        |> watch_calls()

      {:ok, %{action: Atom.to_string(action), group_id: Base.encode64(group_id)}, socket}
    else
      _ -> {:error, %{reason: "not_found"}}
    end
  end

  def join(_topic, _params, _socket), do: {:error, %{reason: "not_found"}}

  @impl true
  def terminate(_reason, socket) do
    Nosilence.CommunityStats.voice_ended(socket.assigns[:voice_session])
  end

  @impl true
  def handle_in("commit", %{"epoch" => epoch} = payload, socket) when is_integer(epoch) do
    with {:ok, commit} <- decode(payload["commit"], @max_message),
         {:ok, welcome} <- decode_optional(payload["welcome"]),
         :ok <-
           Group.commit(
             socket.assigns.voice_channel_id,
             socket.assigns.user.id,
             self(),
             epoch,
             commit,
             welcome
           ) do
      {:reply, :ok, socket}
    else
      _ -> {:reply, {:error, %{reason: "stale"}}, socket}
    end
  end

  # Asked to add someone whose key package is broken or not theirs (ADR 0185).
  def handle_in("refuse", %{"epoch" => epoch}, socket) when is_integer(epoch) do
    Group.refuse(socket.assigns.voice_channel_id, socket.assigns.user.id, self(), epoch)
    {:reply, :ok, socket}
  end

  # Whether the last commit (or the Welcome) was good on this device (ADR 0186).
  def handle_in("applied", %{"epoch" => epoch, "ok" => ok}, socket)
      when is_integer(epoch) and is_boolean(ok) do
    Group.applied(socket.assigns.voice_channel_id, socket.assigns.user.id, self(), epoch, ok)
    {:reply, :ok, socket}
  end

  # The device's state in a call (ADR 0110), for the others' cards.
  def handle_in("state", payload, %{assigns: %{call_id: id}} = socket) do
    meta = %{
      muted: payload["muted"] == true,
      deafened: payload["deafened"] == true,
      away: payload["away"] == true,
      screen_sharing: payload["screen_sharing"] == true,
      watching: watching(payload["watching"])
    }

    Nosilence.Calls.update(id, socket.assigns.user.id, self(), meta)
    {:reply, :ok, assign(socket, :call, %{socket.assigns.call | meta: meta})}
  end

  def handle_in(_event, _payload, socket), do: {:reply, {:error, %{reason: "unknown"}}, socket}

  defp watching(id) when is_binary(id) do
    case Ecto.UUID.cast(id) do
      {:ok, id} -> id
      :error -> nil
    end
  end

  defp watching(_id), do: nil

  @impl true
  def handle_info({:voice_group, event, payload}, socket) when event in ~w(superseded reset) do
    push(socket, event, payload)
    {:stop, :normal, socket}
  end

  def handle_info({:voice_group, event, payload}, socket) do
    push(socket, event, payload)
    {:noreply, socket}
  end

  # The group's process is gone (ADR 0201): the app joins again, with new keys.
  def handle_info({:DOWN, ref, :process, _, _}, %{assigns: %{group: ref}} = socket) do
    push(socket, "reset", %{})
    {:stop, :normal, socket}
  end

  def handle_info({:DOWN, ref, :process, _, _}, %{assigns: %{calls: ref}} = socket) do
    Process.send_after(self(), :resume_call, 100)
    {:noreply, socket}
  end

  def handle_info(:resume_call, socket) do
    if Process.whereis(Nosilence.Calls) do
      resume_call(watch_calls(socket))
    else
      Process.send_after(self(), :resume_call, 100)
      {:noreply, socket}
    end
  end

  # The session was signed out (ADR 0058, 0189).
  def handle_info(%Phoenix.Socket.Broadcast{topic: "session:" <> _} = message, socket),
    do: NosilenceWeb.Gateway.Socket.end_session(socket, message)

  # Community events: losing access ends the voice session at once.
  def handle_info(
        %Phoenix.Socket.Broadcast{event: "member_removed", payload: %{user_id: id}},
        socket
      ) do
    if id == socket.assigns.user.id, do: stop(socket), else: {:noreply, socket}
  end

  def handle_info(%Phoenix.Socket.Broadcast{event: "community_deleted"}, socket), do: stop(socket)
  # Out of the conversation: out of its call.
  def handle_info(:call_removed, socket), do: stop(socket)
  def handle_info(%Phoenix.Socket.Broadcast{}, socket), do: {:noreply, socket}

  defp watch_calls(socket),
    do: assign(socket, :calls, Process.monitor(Process.whereis(Nosilence.Calls)))

  defp resume_call(%{assigns: %{user: user, call_id: id, call: call}} = socket) do
    with {:ok, targets} <- Nosilence.Social.call_targets(user, id),
         was = Map.put(call.beginning, :member_ids, targets.member_ids),
         :ok <- Nosilence.Calls.resume(id, user.id, self(), was) do
      if call.meta, do: Nosilence.Calls.update(id, user.id, self(), call.meta)
      {:noreply, socket}
    else
      _ -> stop(socket)
    end
  end

  defp stop(socket) do
    push(socket, "removed", %{})
    {:stop, :normal, socket}
  end

  defp decode(value, max) when is_binary(value) do
    case Base.decode64(value) do
      {:ok, bytes} when byte_size(bytes) > 0 and byte_size(bytes) <= max -> {:ok, bytes}
      _ -> :error
    end
  end

  defp decode(_value, _max), do: :error

  defp decode_optional(nil), do: {:ok, nil}
  defp decode_optional(value), do: decode(value, @max_message)
end
