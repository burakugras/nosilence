# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.ScheduledMessageController do
  @moduledoc "Scheduled messages (ADR 0121): the author's own, sealed."
  use NosilenceWeb, :controller

  alias Nosilence.ScheduledMessages
  alias NosilenceWeb.SealedParams

  action_fallback NosilenceWeb.FallbackController

  def index(conn, _params),
    do: json(conn, %{scheduled: ScheduledMessages.list(conn.assigns.current_user)})

  def create(conn, params) do
    with {:ok, entry} <-
           ScheduledMessages.schedule(
             conn.assigns.current_user,
             SealedParams.ciphertext(params),
             sealed_params(params)
           ) do
      conn
      |> put_status(:created)
      |> json(%{scheduled: ScheduledMessages.to_payload(entry)})
    end
  end

  def update(conn, %{"id" => id} = params) do
    content = if params["ciphertext"], do: SealedParams.ciphertext(params) || "", else: nil

    with {:ok, entry} <-
           ScheduledMessages.update(
             conn.assigns.current_user,
             id,
             content,
             sealed_params(params)
           ),
         do: json(conn, %{scheduled: ScheduledMessages.to_payload(entry)})
  end

  def send_now(conn, %{"id" => id}) do
    with :ok <- ScheduledMessages.send_now(conn.assigns.current_user, id),
         do: send_resp(conn, :no_content, "")
  end

  def delete(conn, %{"id" => id}) do
    with :ok <- ScheduledMessages.cancel(conn.assigns.current_user, id),
         do: send_resp(conn, :no_content, "")
  end

  defp sealed_params(params),
    do:
      params
      |> SealedParams.params()
      |> Map.merge(Map.take(params, ~w(client_id channel_id conversation_id send_at)))
end
