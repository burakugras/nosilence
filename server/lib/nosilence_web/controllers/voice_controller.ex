# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.VoiceController do
  use NosilenceWeb, :controller

  alias Nosilence.Voice

  action_fallback NosilenceWeb.FallbackController

  @doc "Token for a channel's voice room. Members of the channel's community only."
  def token(conn, %{"channel_id" => channel_id}) do
    with {:ok, join} <- Voice.join_channel(conn.assigns.current_user, channel_id),
         do: json(conn, join)
  end

  @doc "Starts or joins the call in a conversation (ADR 0110). Its members only."
  def start_call(conn, %{"id" => id}) do
    with {:ok, join} <- Voice.join_call(conn.assigns.current_user, id),
         do: json(conn, join)
  end

  @doc "Does not answer the call: the ringing stops on the user's devices."
  def decline_call(conn, %{"id" => id}) do
    user = conn.assigns.current_user

    with {:ok, id} <- Ecto.UUID.cast(id),
         true <- Nosilence.Social.member?(user, id) do
      :ok = Nosilence.Calls.decline(id, user.id)
      send_resp(conn, :no_content, "")
    else
      _ -> {:error, :not_found}
    end
  end
end
