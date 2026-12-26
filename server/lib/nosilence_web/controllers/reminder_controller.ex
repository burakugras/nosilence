# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.ReminderController do
  @moduledoc "Reminders on messages (ADR 0120)."
  use NosilenceWeb, :controller

  alias Nosilence.Reminders

  action_fallback NosilenceWeb.FallbackController

  def index(conn, _params),
    do: json(conn, %{reminders: Reminders.pending(conn.assigns.current_user)})

  @doc "The reminders not yet due, as inbox items (ADR 0152)."
  def upcoming(conn, _params),
    do: json(conn, %{items: Nosilence.Inbox.upcoming(conn.assigns.current_user)})

  def update(conn, params) do
    with :ok <-
           Reminders.set(conn.assigns.current_user, params["kind"], params["id"], params["at"]),
         do: send_resp(conn, :no_content, "")
  end

  def delete(conn, params) do
    with :ok <- Reminders.cancel(conn.assigns.current_user, params["kind"], params["id"]),
         do: send_resp(conn, :no_content, "")
  end
end
