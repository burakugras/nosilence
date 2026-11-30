# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Keys.AccountKeys do
  @moduledoc "An account's public keys and its vault of secret keys (ADR 0029)."
  use Ecto.Schema
  import Ecto.Changeset

  @primary_key {:user_id, :binary_id, autogenerate: false}

  # X25519 then Ed25519 public keys.
  @public_bytes 64
  # Nonce, the sealed account secret and its tag, with room for later fields.
  @max_vault 1024
  @salt_bytes 16
  # What opens the vault: the account's password, or a message password
  # (accounts that sign in with Google have no password).
  @secrets ~w(password message_password)

  schema "account_keys" do
    field :public_key, :binary
    field :vault, :binary
    field :vault_salt, :binary
    field :vault_secret, :string

    timestamps(type: :utc_datetime_usec)
  end

  def changeset(keys, attrs) do
    keys
    |> cast(attrs, [:public_key, :vault, :vault_salt, :vault_secret])
    |> validate_required([:public_key, :vault, :vault_salt, :vault_secret])
    |> validate_bytes(:public_key, &(&1 == @public_bytes))
    |> validate_bytes(:vault, &(&1 > 0 and &1 <= @max_vault))
    |> validate_bytes(:vault_salt, &(&1 == @salt_bytes))
    |> validate_inclusion(:vault_secret, @secrets)
  end

  defp validate_bytes(changeset, field, ok?) do
    validate_change(changeset, field, fn _, value ->
      if ok?.(byte_size(value)), do: [], else: [{field, "has the wrong size"}]
    end)
  end
end
