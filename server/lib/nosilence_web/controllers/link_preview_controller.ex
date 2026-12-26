# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.LinkPreviewController do
  @moduledoc """
  Link previews for the web app (ADR 0041): the start of a page, or a
  picture, fetched for the sender's app. The link is never logged.
  """
  use NosilenceWeb, :controller

  alias Nosilence.LinkPreviews

  action_fallback NosilenceWeb.FallbackController

  def page(conn, %{"url" => url}) do
    with {:ok, got} <- LinkPreviews.fetch(conn.assigns.current_user, url, :page),
         do: json(conn, %{url: got.url, html: html(got.body)})
  end

  # Reviewed (ADR 0150): the type is a raster picture type
  # (LinkPreviews.acceptable?/2), sent with nosniff and a sandboxing CSP
  # (ADR 0149).
  # sobelow_skip ["XSS.ContentType", "XSS.SendResp"]
  def image(conn, %{"url" => url}) do
    with {:ok, got} <- LinkPreviews.fetch(conn.assigns.current_user, url, :image) do
      conn |> put_resp_content_type(got.type, nil) |> send_resp(200, got.body)
    end
  end

  # As text for the app's parser; bytes that are not UTF-8 are dropped.
  defp html(body) do
    case :unicode.characters_to_binary(body) do
      text when is_binary(text) -> text
      {_, valid, _} -> valid
    end
  end
end
