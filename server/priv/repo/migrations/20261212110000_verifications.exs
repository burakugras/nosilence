# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.Verifications do
  use Ecto.Migration

  # Whom a user verified (ADR 0050): the identity key they saw, signed with
  # their own identity key, so the server cannot make one up.
  def change do
    create table(:verifications, primary_key: false) do
      add :verifier_id, references(:users, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :verified_id, references(:users, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :identity_key, :binary, null: false
      add :signature, :binary, null: false
      timestamps(type: :utc_datetime_usec)
    end

    create index(:verifications, [:verified_id])
  end
end
