# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.CommunityStats do
  use Ecto.Migration

  # Community statistics for the owner (ADR 0132): time in voice channels and
  # members coming and going. Both are kept 90 days.
  def change do
    create table(:voice_sessions, primary_key: false) do
      add :id, :binary_id, primary_key: true

      add :community_id, references(:communities, type: :binary_id, on_delete: :delete_all),
        null: false

      add :channel_id, references(:channels, type: :binary_id, on_delete: :delete_all),
        null: false

      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false
      add :started_at, :utc_datetime, null: false
      add :ended_at, :utc_datetime
    end

    create index(:voice_sessions, [:community_id, :started_at])

    # Who is not stored: only that someone came (and by which invite) or went.
    create table(:membership_changes, primary_key: false) do
      add :id, :binary_id, primary_key: true

      add :community_id, references(:communities, type: :binary_id, on_delete: :delete_all),
        null: false

      add :kind, :string, null: false
      add :invite_id, references(:invites, type: :binary_id, on_delete: :nilify_all)
      add :inserted_at, :utc_datetime, null: false
    end

    create index(:membership_changes, [:community_id, :inserted_at])
  end
end
