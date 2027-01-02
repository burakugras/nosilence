# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.AllAtOnce do
  use Ecto.Migration

  # ADR 0213: when someone last wrote where slow mode is on, kept apart from
  # the message, which they may delete.
  def change do
    create table(:slow_mode_paces, primary_key: false) do
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :place, :binary_id, primary_key: true

      add :channel_id, references(:channels, type: :binary_id, on_delete: :delete_all),
        null: false

      add :at, :utc_datetime_usec, null: false
    end

    create index(:slow_mode_paces, [:channel_id])
    create index(:slow_mode_paces, [:at])
  end
end
