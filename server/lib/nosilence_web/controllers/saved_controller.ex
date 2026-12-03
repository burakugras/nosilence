# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.SavedController do
  @moduledoc "Saved messages (ADR 0043): the user's bookmarks."
  use NosilenceWeb, :controller

  alias Nosilence.Saved

  action_fallback NosilenceWeb.FallbackController

  def index(conn, params) do
    with {:ok, page} <- Saved.list(conn.assigns.current_user, params["before"]),
         do: json(conn, page)
  end

  def ids(conn, _params), do: json(conn, %{saved: Saved.ids(conn.assigns.current_user)})

  def update(conn, params) do
    with :ok <-
           Saved.set(conn.assigns.current_user, params["kind"], params["id"], params["saved"]),
         do: send_resp(conn, :no_content, "")
  end
end
