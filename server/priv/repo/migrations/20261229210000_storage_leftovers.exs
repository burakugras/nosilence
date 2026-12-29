# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.StorageLeftovers do
  use Ecto.Migration

  # Files to delete that the store did not delete, for it was away (ADR 0186).
  def change do
    create table(:storage_leftovers, primary_key: false) do
      add :key, :text, primary_key: true
      add :inserted_at, :utc_datetime_usec, null: false
    end
  end
end
