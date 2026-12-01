# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.KeyEscrow do
  use Ecto.Migration

  # The server's escrow of keys (ADR 0032): each account's secret keys, and
  # each message key version, also sealed to the server's escrow key. The
  # password vault becomes optional (accounts without a password have none).
  def change do
    alter table(:account_keys) do
      add :escrow, :binary
      modify :vault, :binary, null: true, from: {:binary, null: false}
      modify :vault_salt, :binary, null: true, from: {:binary, null: false}
      modify :vault_secret, :string, null: true, from: {:string, null: false}
    end

    alter table(:key_versions) do
      add :escrow, :binary
    end
  end
end
