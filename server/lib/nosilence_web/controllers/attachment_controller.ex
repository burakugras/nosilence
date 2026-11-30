# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.AttachmentController do
  @moduledoc "Uploading files for messages (ADR 0027)."
  use NosilenceWeb, :controller

  alias Nosilence.Attachments

  action_fallback NosilenceWeb.FallbackController

  @doc "Asks to upload `bytes` encrypted bytes: an id and a link to put them to."
  def create(conn, params) do
    with {:ok, id, url} <- Attachments.create_upload(conn.assigns.current_user, params["bytes"]) do
      conn |> put_status(:created) |> json(%{id: id, upload_url: url})
    end
  end

  @doc "How much the user stores, and the quota."
  def usage(conn, _params), do: json(conn, Attachments.usage(conn.assigns.current_user))
end
