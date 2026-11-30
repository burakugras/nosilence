# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.CreateAccountKeys do
  use Ecto.Migration

  def change do
    # The salt the apps stretch the password with (ADR 0029): what they send to
    # sign in is a login key derived from the password, never the password.
    alter table(:users) do
      add :key_salt, :binary
    end

    # One per account: its public keys, and its secret keys in a vault the
    # server cannot open (encrypted on the device with a key from the password,
    # or from a message password for accounts without one).
    create table(:account_keys, primary_key: false) do
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :public_key, :binary, null: false
      add :vault, :binary, null: false
      add :vault_salt, :binary, null: false
      add :vault_secret, :string, null: false

      timestamps(type: :utc_datetime_usec)
    end
  end
end
