# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.WebhookController do
  @moduledoc """
  Webhooks (ADR 0123): managed in a channel's settings, and the public link
  outside services post to (`execute`, no session: the secret is the key).
  """
  use NosilenceWeb, :controller

  alias Nosilence.Webhooks

  action_fallback NosilenceWeb.FallbackController

  import NosilenceWeb.RateLimited, only: [per_user: 2]

  plug :per_user,
       :community_change
       when action in [:create, :update, :renew, :set_avatar, :remove_avatar, :delete]

  def index(conn, %{"channel_id" => channel_id}) do
    with {:ok, hooks} <- Webhooks.list(conn.assigns.current_user, channel_id),
         do: json(conn, %{webhooks: Enum.map(hooks, &Webhooks.to_payload/1)})
  end

  def create(conn, %{"channel_id" => channel_id} = params) do
    with {:ok, hook, secret} <-
           Webhooks.create(conn.assigns.current_user, channel_id, params["name"]) do
      conn |> put_status(:created) |> json(with_url(hook, secret))
    end
  end

  def update(conn, %{"id" => id} = params) do
    with {:ok, hook} <- Webhooks.rename(conn.assigns.current_user, id, params["name"]),
         do: json(conn, %{webhook: Webhooks.to_payload(hook)})
  end

  def renew(conn, %{"id" => id}) do
    with {:ok, hook, secret} <- Webhooks.renew(conn.assigns.current_user, id),
         do: json(conn, with_url(hook, secret))
  end

  def set_avatar(conn, %{"id" => id} = params) do
    with {:ok, image} <- decode(params["image"]),
         {:ok, hook} <- Webhooks.set_avatar(conn.assigns.current_user, id, image),
         do: json(conn, %{webhook: Webhooks.to_payload(hook)})
  end

  def remove_avatar(conn, %{"id" => id}) do
    with {:ok, hook} <- Webhooks.set_avatar(conn.assigns.current_user, id, nil),
         do: json(conn, %{webhook: Webhooks.to_payload(hook)})
  end

  def delete(conn, %{"id" => id}) do
    with :ok <- Webhooks.delete(conn.assigns.current_user, id),
         do: send_resp(conn, :no_content, "")
  end

  def avatar(conn, %{"id" => id}) do
    with {:ok, image} <- Webhooks.avatar(conn.assigns.current_user, id) do
      conn
      |> put_resp_content_type("image/webp", nil)
      |> put_resp_header("cache-control", "private, max-age=31536000, immutable")
      |> put_resp_header("x-content-type-options", "nosniff")
      |> put_resp_header("content-security-policy", "default-src 'none'; sandbox")
      |> send_resp(200, image)
    end
  end

  @doc "An outside service posts. 204, or with `?wait=true` the message (as Discord)."
  def execute(conn, %{"id" => id, "secret" => secret} = params) do
    body = Map.drop(params, ["id", "secret", "wait"])

    with {:ok, message} <- Webhooks.execute(id, secret, body) do
      if params["wait"] in ["true", "1"],
        do: json(conn, %{id: message.id, channel_id: message.channel_id}),
        else: send_resp(conn, :no_content, "")
    end
  end

  # The secret is in the link: shown once, with the whole link to copy.
  defp with_url(hook, secret) do
    %{
      webhook: Webhooks.to_payload(hook),
      url: NosilenceWeb.Endpoint.url() <> "/api/hooks/#{hook.id}/#{secret}"
    }
  end

  defp decode(image) when is_binary(image) do
    case Base.decode64(image) do
      {:ok, bytes} -> {:ok, bytes}
      :error -> {:error, :invalid_image}
    end
  end

  defp decode(_image), do: {:error, :invalid_image}
end
