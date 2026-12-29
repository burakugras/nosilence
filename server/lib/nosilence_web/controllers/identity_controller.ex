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
        conn
        |> put_status(:conflict)
        |> json(%{error: gettext("this account already has an identity")})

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

  @doc "Public identity keys of people: `?ids=a,b`."
  def keys(conn, params) do
    ids = if is_binary(params["ids"]), do: String.split(params["ids"], ",", trim: true), else: []
    keys = Map.new(Identity.keys_of(ids), fn {id, key} -> {id, Base.encode64(key)} end)
    json(conn, %{identity_keys: keys})
  end

  def verifications(conn, _params) do
    list =
      for v <- Identity.verifications(conn.assigns.current_user) do
        %{
          user_id: v.verified_id,
          identity_key: Base.encode64(v.identity_key),
          signature: Base.encode64(v.signature)
        }
      end

    json(conn, %{verifications: list})
  end

  def verify(conn, %{"user_id" => user_id} = params) do
    with {:ok, key} <- decode(params["identity_key"]),
         {:ok, signature} <- decode(params["signature"]),
         :ok <- Identity.verify(conn.assigns.current_user, user_id, key, signature),
         do: send_resp(conn, :no_content, "")
  end

  def unverify(conn, %{"user_id" => user_id}) do
    :ok = Identity.unverify(conn.assigns.current_user, user_id)
    send_resp(conn, :no_content, "")
  end

  def relay_verification(conn, %{"user_id" => user_id} = params) do
    with :ok <- Identity.relay_verification(conn.assigns.current_user, user_id, params),
         do: send_resp(conn, :no_content, "")
  end
end
