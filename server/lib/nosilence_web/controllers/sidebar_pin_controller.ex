# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.SidebarPinController do
  @moduledoc "Channels and conversations pinned to the user's sidebar (ADR 0161)."
  use NosilenceWeb, :controller

  alias Nosilence.SidebarPins

  action_fallback NosilenceWeb.FallbackController

  def index(conn, _params),
    do: json(conn, %{pins: SidebarPins.list(conn.assigns.current_user)})

  def reorder(conn, params) do
    with :ok <- SidebarPins.reorder(conn.assigns.current_user, params["ids"]),
         do: send_resp(conn, :no_content, "")
  end

  def pin(conn, %{"type" => type, "id" => id}) do
    with :ok <- SidebarPins.pin(conn.assigns.current_user, type, id),
         do: send_resp(conn, :no_content, "")
  end

  def unpin(conn, %{"type" => type, "id" => id}) do
    with :ok <- SidebarPins.unpin(conn.assigns.current_user, type, id),
         do: send_resp(conn, :no_content, "")
  end
end
