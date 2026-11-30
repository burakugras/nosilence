# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.KeysController do
  @moduledoc "The signed-in user's account keys and vault (ADR 0029)."
  use NosilenceWeb, :controller

  alias Nosilence.Keys

  def show(conn, _params) do
    case Keys.get(conn.assigns.current_user) do
      nil -> conn |> put_status(:not_found) |> json(%{error: "no keys yet"})
      keys -> json(conn, %{keys: payload(keys)})
    end
  end

  @doc "Stores the first keys; `replace: true` starts over with new ones."
  def put(conn, params) do
    with {:ok, attrs} <- decode(params),
         {:ok, keys} <-
           Keys.put(conn.assigns.current_user, attrs, replace: params["replace"] == true) do
      json(conn, %{keys: payload(keys)})
    else
      {:error, :keys_exist} ->
        conn |> put_status(:conflict) |> json(%{error: "this account already has keys"})

      {:error, %Ecto.Changeset{} = changeset} ->
        conn
        |> put_status(:unprocessable_entity)
        |> json(NosilenceWeb.ChangesetJSON.errors(changeset))

      :error ->
        conn |> put_status(:unprocessable_entity) |> json(%{error: "keys must be Base64"})
    end
  end

  defp decode(params) do
    Enum.reduce_while(~w(public_key vault vault_salt), {:ok, %{}}, fn field, {:ok, acc} ->
      with value when is_binary(value) <- params[field],
           {:ok, bytes} <- Base.decode64(value) do
        {:cont, {:ok, Map.put(acc, field, bytes)}}
      else
        _ -> {:halt, :error}
      end
    end)
    |> case do
      {:ok, attrs} -> {:ok, Map.put(attrs, "vault_secret", params["vault_secret"])}
      :error -> :error
    end
  end

  defp payload(keys) do
    %{
      public_key: Base.encode64(keys.public_key),
      vault: Base.encode64(keys.vault),
      vault_salt: Base.encode64(keys.vault_salt),
      vault_secret: keys.vault_secret
    }
  end
end
