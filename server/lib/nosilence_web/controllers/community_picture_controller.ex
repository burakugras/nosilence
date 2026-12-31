# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.CommunityPictureController do
  @moduledoc "A community's picture (ADR 0159)."
  use NosilenceWeb, :controller

  alias Nosilence.Communities.Picture
  alias Nosilence.Profiles

  action_fallback NosilenceWeb.FallbackController

  import NosilenceWeb.RateLimited, only: [per_user: 2]
  plug :per_user, :community_change when action in [:set, :remove]

  @doc "Body: `{\"image\": <Base64 WebP>}`."
  def set(conn, %{"id" => id, "image" => image}) when is_binary(image) do
    # Base64 is a third larger: refuse an oversized body before decoding it.
    with true <-
           byte_size(image) <= div(Profiles.max_avatar_bytes() * 4, 3) + 4 ||
             {:error, :image_too_large},
         {:ok, bytes} <- decode(image),
         {:ok, community} <- Picture.set(conn.assigns.current_user, id, bytes),
         do: json(conn, %{community: %{id: community.id, picture: community.picture_version}})
  end

  def set(_conn, _params), do: {:error, :invalid_image}

  def remove(conn, %{"id" => id}) do
    with {:ok, community} <- Picture.remove(conn.assigns.current_user, id),
         do: json(conn, %{community: %{id: community.id, picture: nil}})
  end

  @doc "The image; the address carries the version (`?v=`), so it is kept for long."
  def show(conn, %{"id" => id}) do
    with {:ok, image} <- Picture.fetch(conn.assigns.current_user, id) do
      conn
      |> put_resp_content_type("image/webp", nil)
      |> put_resp_header("cache-control", "private, max-age=31536000, immutable")
      |> put_resp_header("x-content-type-options", "nosniff")
      |> put_resp_header("content-security-policy", "default-src 'none'; sandbox")
      |> send_resp(200, image)
    end
  end

  defp decode(image) do
    case Base.decode64(image) do
      {:ok, bytes} -> {:ok, bytes}
      :error -> {:error, :invalid_image}
    end
  end
end
