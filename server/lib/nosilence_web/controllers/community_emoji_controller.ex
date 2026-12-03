# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.CommunityEmojiController do
  @moduledoc "A community's own emoji (ADR 0038)."
  use NosilenceWeb, :controller

  alias Nosilence.CommunityEmoji

  action_fallback NosilenceWeb.FallbackController

  def index(conn, %{"id" => id}) do
    with {:ok, emoji} <- CommunityEmoji.list(conn.assigns.current_user, id),
         do: json(conn, %{emoji: emoji, max: CommunityEmoji.max_per_community()})
  end

  def create_upload(conn, %{"id" => id} = params) do
    with {:ok, emoji_id, url} <-
           CommunityEmoji.create_upload(conn.assigns.current_user, id, params["bytes"]) do
      conn |> put_status(:created) |> json(%{id: emoji_id, upload_url: url})
    end
  end

  def finish(conn, %{"id" => id, "emoji_id" => emoji_id} = params) do
    with {:ok, emoji} <- CommunityEmoji.finish(conn.assigns.current_user, id, emoji_id, params),
         do: json(conn, %{emoji: emoji})
  end

  def delete(conn, %{"id" => id, "emoji_id" => emoji_id}) do
    with :ok <- CommunityEmoji.delete(conn.assigns.current_user, id, emoji_id),
         do: send_resp(conn, :no_content, "")
  end
end
