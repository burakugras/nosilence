# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Keys.AccountKeys do
  @moduledoc """
  An account's public keys, its secret keys sealed to the server's escrow
  (ADR 0032), and, for accounts with a password, a vault the password opens
  (ADR 0029).
  """
  use Ecto.Schema
  import Ecto.Changeset

  @primary_key {:user_id, :binary_id, autogenerate: false}

  # X25519 then Ed25519 public keys.
  @public_bytes 64
  # Nonce, the sealed account secret and its tag, with room for later fields.
  @max_vault 1024
  # Ephemeral key, nonce, the sealed account secret and its tag.
  @max_escrow 256
  @salt_bytes 16

  schema "account_keys" do
    field :public_key, :binary
    field :escrow, :binary
    field :vault, :binary
    field :vault_salt, :binary
    # "password" when the vault is sealed with the account's password; older
    # rows may say "message_password" (removed with ADR 0032).
    field :vault_secret, :string

    timestamps(type: :utc_datetime_usec)
  end

  def changeset(keys, attrs) do
    keys
    |> cast(attrs, [:public_key, :escrow, :vault, :vault_salt, :vault_secret])
    |> validate_required([:public_key, :escrow])
    |> validate_bytes(:public_key, &(&1 == @public_bytes))
    |> validate_bytes(:escrow, &(&1 > 0 and &1 <= @max_escrow))
    |> validate_vault()
  end

  # A vault comes whole (sealed, its salt, "password"), or not at all.
  defp validate_vault(changeset) do
    if get_field(changeset, :vault) do
      changeset
      |> validate_required([:vault_salt, :vault_secret])
      |> validate_bytes(:vault, &(&1 > 0 and &1 <= @max_vault))
      |> validate_bytes(:vault_salt, &(&1 == @salt_bytes))
      |> validate_inclusion(:vault_secret, ["password"])
    else
      changeset |> put_change(:vault_salt, nil) |> put_change(:vault_secret, nil)
    end
  end

  defp validate_bytes(changeset, field, ok?) do
    validate_change(changeset, field, fn _, value ->
      if ok?.(byte_size(value)), do: [], else: [{field, "has the wrong size"}]
    end)
  end
end
