# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.IdentityController do
  @moduledoc "The signed-in user's call identity key and pairing (ADR 0050)."
  use NosilenceWeb, :controller

  alias Nosilence.Identity

  action_fallback NosilenceWeb.FallbackController

  def show(conn, _params) do
    key = Identity.get(conn.assigns.current_user)
    json(conn, %{identity_key: key && Base.encode64(key)})
  end

  @doc "The first identity key; `replace: true` starts over with a new one."
  def put(conn, params) do
    with {:ok, key} <- decode(params["identity_key"]),
         :ok <-
           Identity.put(conn.assigns.current_user, key, replace: params["replace"] == true) do
      send_resp(conn, :no_content, "")
    else
      {:error, :exists} ->
        conn |> put_status(:conflict) |> json(%{error: "this account already has an identity"})

      error ->
        error
    end
  end

  def pairing(conn, params) do
    with :ok <- Identity.relay(conn.assigns.current_user, params),
         do: send_resp(conn, :no_content, "")
  end

  defp decode(value) when is_binary(value) do
    case Base.decode64(value) do
      {:ok, bytes} -> {:ok, bytes}
      :error -> {:error, {:invalid, "identity_key"}}
    end
  end

  defp decode(_), do: {:error, {:invalid, "identity_key"}}
end
