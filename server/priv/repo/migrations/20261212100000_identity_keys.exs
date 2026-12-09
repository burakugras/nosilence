# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.IdentityKeys do
  use Ecto.Migration

  # Call identity keys (ADR 0050): the public half only; the secret never
  # reaches the server outside the password vault.
  def change do
    create table(:identity_keys, primary_key: false) do
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :public_key, :binary, null: false
      timestamps(type: :utc_datetime_usec)
    end
  end
end
