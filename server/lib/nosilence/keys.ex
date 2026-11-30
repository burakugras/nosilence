# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Keys do
  @moduledoc """
  Account keys for end-to-end encrypted text (ADR 0029). The server keeps each
  account's public keys and its vault, sealed on the device; it can open
  neither the vault nor anything encrypted to those keys.
  """
  alias Nosilence.Accounts.User
  alias Nosilence.Keys.AccountKeys
  alias Nosilence.Repo

  @doc "The user's keys and vault, or nil before the first device made them."
  def get(%User{id: id}), do: Repo.get(AccountKeys, id)

  @doc """
  Stores the user's first keys. With `replace: true` new keys take the place of
  the old ones (the user started over without the old password); whatever was
  encrypted to the old keys can no longer be opened.
  """
  def put(%User{id: id} = user, attrs, opts \\ []) do
    result =
      case get(user) do
        nil ->
          %AccountKeys{user_id: id} |> AccountKeys.changeset(attrs) |> Repo.insert()

        existing ->
          if Keyword.get(opts, :replace, false),
            do: existing |> AccountKeys.changeset(attrs) |> Repo.update(),
            else: {:error, :keys_exist}
      end

    # New public keys: members' apps seal the communities' keys to them (ADR 0030).
    with {:ok, keys} <- result do
      Nosilence.CommunityKeys.account_keys_changed(user)
      {:ok, keys}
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
