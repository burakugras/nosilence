# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Keys do
  @moduledoc """
  Account keys (ADR 0029). The server keeps each account's public keys, its
  vault (sealed on the device with the password) and its escrow: the secret
  keys sealed to the server's escrow key (ADR 0032), which the server opens
  for a signed-in user whose device has no keys yet, whatever happened to
  their password.
  """
  alias Nosilence.Accounts.User
  alias Nosilence.Keys.AccountKeys
  alias Nosilence.Repo

  @doc "The user's keys and vault, or nil before the first device made them."
  def get(%User{id: id}), do: Repo.get(AccountKeys, id)

  @doc """
  Stores the user's first keys. With `replace: true` the row is replaced: the
  same keys with a new vault (after a password reset), or new keys.
  """
  def put(%User{id: id} = user, attrs, opts \\ []) do
    result =
      case get(user) do
        nil ->
          %AccountKeys{user_id: id} |> AccountKeys.changeset(attrs) |> Repo.insert()

        existing ->
          if Keyword.get(opts, :replace, false),
            # A whole new row: nothing of the old one (its vault) carries over.
            do:
              %AccountKeys{user_id: id, inserted_at: existing.inserted_at}
              |> AccountKeys.changeset(attrs)
              |> Repo.insert(on_conflict: :replace_all, conflict_target: :user_id),
            else: {:error, :keys_exist}
      end

    # New public keys: members' apps seal the communities' keys to them (ADR 0030).
    with {:ok, keys} <- result do
      Nosilence.GroupKeys.account_keys_changed(user)
      {:ok, keys}
    end
  end

  @doc "What the escrow is bound to for an account."
  def escrow_context(user_id), do: "nosilence account escrow v1|" <> user_id

  @doc """
  The user's secret keys from the escrow (ADR 0032): for a signed-in user's
  new device, or after the password was reset. `{:ok, secret}` or
  `{:error, :not_found}` before the first device made keys.
  """
  def recover(%User{id: id} = user) do
    with %AccountKeys{escrow: sealed} when is_binary(sealed) <- get(user),
         {:ok, secret} <- Nosilence.Escrow.open(sealed, escrow_context(id)) do
      {:ok, secret}
    else
      _ -> {:error, :not_found}
    end
  end

  @doc """
  The salt the apps stretch a password with before signing in. Unknown emails,
  and accounts without a password, get a made-up salt that stays the same, so
  the answer does not reveal which emails have an account.
  """
  def login_salt(email) when is_binary(email) do
    case Nosilence.Accounts.get_user_by_email(email) do
      %User{hashed_password: hash, key_salt: salt} when is_binary(hash) and is_binary(salt) ->
        salt

      _ ->
        normalized = email |> String.trim() |> String.downcase()
        secret = Application.fetch_env!(:nosilence, NosilenceWeb.Endpoint)[:secret_key_base]
        binary_part(:crypto.mac(:hmac, :sha256, secret, "login salt:" <> normalized), 0, 16)
    end
  end
end
