# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Gateway.Socket do
  @moduledoc """
  The real-time connection (WebSocket). Clients connect with a 60-second
  ticket from `POST /api/socket-token`, sent in the WebSocket handshake header
  (not the URL, so it never lands in proxy logs). Another site cannot open a
  connection with the user's cookie, because it cannot obtain a ticket.
  """
  use Phoenix.Socket

  alias Nosilence.Accounts

  channel "community:*", NosilenceWeb.Gateway.CommunityChannel
  channel "voice:*", NosilenceWeb.Gateway.VoiceChannel
  channel "call:*", NosilenceWeb.Gateway.VoiceChannel
  channel "user:*", NosilenceWeb.Gateway.UserChannel

  @salt "gateway socket"
  @max_age 60

  @doc """
  A short-lived ticket for opening a connection as `user`, from the session
  `session_id`: signing that session out closes the connection (ADR 0058).
  """
  def sign_ticket(user, session_id \\ nil),
    do: Phoenix.Token.sign(NosilenceWeb.Endpoint, @salt, {user.id, session_id})

  @impl true
  def connect(_params, socket, %{auth_token: ticket} = info) when is_binary(ticket) do
    with {:ok, {user_id, session_id}} <-
           Phoenix.Token.verify(socket, @salt, ticket, max_age: @max_age),
         %Accounts.User{} = user <- Accounts.get_user(user_id) do
      # Legally required traffic record of the connection (ADR 0009).
      # Behind a trusted proxy: the client's address and port (ADR 0149).
      with %{address: ip, port: port} <- info[:peer_data] do
        headers = for {name, value} <- info[:x_headers] || [], do: {String.downcase(name), value}
        {client_ip, client_port} = NosilenceWeb.Plugs.RemoteIp.client(ip, port, headers)
        Nosilence.TrafficLog.record(user.id, "connect", {client_ip, client_port || port})
      end

      Nosilence.Metrics.count("connections")

      {:ok, socket |> assign(:user, user) |> assign(:session_id, session_id)}
    else
      _ -> :error
    end
  end

  def connect(_params, _socket, _connect_info), do: :error

  @doc "Lets the server close all of a user's connections (sign-out, password reset)."
  @impl true
  def id(socket), do: socket_id(socket.assigns.user.id)

  def socket_id(user_id), do: "user_socket:" <> user_id

  def disconnect_user(user_id),
    do: NosilenceWeb.Endpoint.broadcast(socket_id(user_id), "disconnect", %{})

  @doc """
  Closes the connections opened from one session (signed out on its own, or
  from another device's sessions list). Each connection's `user:` channel
  checks the id and closes its connection (`UserChannel`).
  """
  def disconnect_session(user_id, session_id) do
    NosilenceWeb.Endpoint.broadcast("user:" <> user_id, "session_ended", %{id: session_id})
  end
end
