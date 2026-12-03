# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.CommunityEvents do
  use Ecto.Migration

  # Scheduled events (ADR 0045): a community's gatherings, in one of its voice
  # channels or somewhere else, and who is interested.
  def change do
    create table(:community_events, primary_key: false) do
      add :id, :binary_id, primary_key: true

      add :community_id, references(:communities, type: :binary_id, on_delete: :delete_all),
        null: false

      add :creator_id, references(:users, type: :binary_id, on_delete: :nilify_all)
      add :title, :string, size: 100, null: false
      add :description, :text
      add :channel_id, references(:channels, type: :binary_id, on_delete: :nilify_all)
      add :location, :string, size: 100
      add :starts_at, :utc_datetime, null: false
      add :ends_at, :utc_datetime
      add :started_at, :utc_datetime
      add :ended_at, :utc_datetime
      add :start_notified_at, :utc_datetime
      timestamps(type: :utc_datetime_usec)
    end

    create index(:community_events, [:community_id, :starts_at])
    create index(:community_events, [:ended_at])

    create table(:community_event_interests, primary_key: false) do
      add :event_id, references(:community_events, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      timestamps(type: :utc_datetime_usec, updated_at: false)
    end

    create index(:community_event_interests, [:user_id])
  end
end
