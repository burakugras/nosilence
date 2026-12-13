# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.KeysController do
  @moduledoc "The signed-in user's account keys, vault (ADR 0029) and escrow (ADR 0032)."
  use NosilenceWeb, :controller

  alias Nosilence.Keys

  def show(conn, _params) do
    case Keys.get(conn.assigns.current_user) do
      nil -> conn |> put_status(:not_found) |> json(%{error: gettext("no keys yet")})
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
        conn |> put_status(:conflict) |> json(%{error: gettext("this account already has keys")})

      {:error, %Ecto.Changeset{} = changeset} ->
        conn
        |> put_status(:unprocessable_entity)
        |> json(NosilenceWeb.ChangesetJSON.errors(changeset))

      :error ->
        conn
        |> put_status(:unprocessable_entity)
        |> json(%{error: gettext("keys must be Base64")})
    end
  end

  @doc """
  The user's secret keys from the server's escrow (ADR 0032), for a device
  that cannot open the vault: a new one, or after a password reset.
  """
  def recover(conn, _params) do
    user = conn.assigns.current_user

    with :ok <- Nosilence.RateLimit.hit(:key_recover, user.id),
         {:ok, secret} <- Keys.recover(user) do
      json(conn, %{secret: Base.encode64(secret)})
    else
      {:error, :not_found} ->
        conn |> put_status(:not_found) |> json(%{error: gettext("no keys yet")})

      {:error, :rate_limited, _ms} ->
        conn |> put_status(429) |> json(%{error: gettext("too many tries")})
    end
  end

  @doc "The server's escrow public key, which the apps seal keys to."
  def escrow(conn, _params),
    do: json(conn, %{public_key: Base.encode64(Nosilence.Escrow.public_key())})

  # Required: the public key and escrow; the vault is optional.
  defp decode(params) do
    Enum.reduce_while(~w(public_key escrow vault vault_salt), {:ok, %{}}, fn field, {:ok, acc} ->
      case params[field] do
        nil ->
          {:cont, {:ok, acc}}

        value when is_binary(value) ->
          case Base.decode64(value) do
            {:ok, bytes} -> {:cont, {:ok, Map.put(acc, field, bytes)}}
            :error -> {:halt, :error}
          end

        _ ->
          {:halt, :error}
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
      has_escrow: not is_nil(keys.escrow),
      vault: keys.vault && Base.encode64(keys.vault),
      vault_salt: keys.vault_salt && Base.encode64(keys.vault_salt),
      vault_secret: keys.vault_secret
    }
  end
end
