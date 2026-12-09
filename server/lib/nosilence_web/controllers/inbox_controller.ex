# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.InboxController do
  @moduledoc "The inbox (ADR 0049): mentions of the user and replies to them."
  use NosilenceWeb, :controller

  alias Nosilence.Inbox

  action_fallback NosilenceWeb.FallbackController

  def index(conn, params) do
    with {:ok, page} <- Inbox.list(conn.assigns.current_user, params), do: json(conn, page)
  end

  def count(conn, _params), do: json(conn, %{count: Inbox.new_count(conn.assigns.current_user)})

  @doc "Whether group chats come in too: `%{\"group_chats\" => boolean}`."
  def settings(conn, params) do
    with :ok <- Inbox.set_group_chats(conn.assigns.current_user, params["group_chats"]),
         do: send_resp(conn, :no_content, "")
  end

  def seen(conn, _params) do
    :ok = Inbox.mark_seen(conn.assigns.current_user)
    send_resp(conn, :no_content, "")
  end
end
