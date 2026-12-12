# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.CommunityStickerController do
  @moduledoc "A community's stickers (ADR 0065), kept like its emoji."
  use NosilenceWeb, :controller

  alias Nosilence.CommunityEmoji

  action_fallback NosilenceWeb.FallbackController

  @kind "sticker"

  def index(conn, %{"id" => id}) do
    with {:ok, stickers} <- CommunityEmoji.list(conn.assigns.current_user, id, @kind),
         do: json(conn, %{stickers: stickers, max: CommunityEmoji.max_per_community(@kind)})
  end

  def create_upload(conn, %{"id" => id} = params) do
    with {:ok, sticker_id, url} <-
           CommunityEmoji.create_upload(conn.assigns.current_user, id, params["bytes"], @kind) do
      conn |> put_status(:created) |> json(%{id: sticker_id, upload_url: url})
    end
  end

  def finish(conn, %{"id" => id, "sticker_id" => sticker_id} = params) do
    with {:ok, sticker} <-
           CommunityEmoji.finish(conn.assigns.current_user, id, sticker_id, params, @kind),
         do: json(conn, %{sticker: sticker})
  end

  def delete(conn, %{"id" => id, "sticker_id" => sticker_id}) do
    with :ok <- CommunityEmoji.delete(conn.assigns.current_user, id, sticker_id, @kind),
         do: send_resp(conn, :no_content, "")
  end
end
