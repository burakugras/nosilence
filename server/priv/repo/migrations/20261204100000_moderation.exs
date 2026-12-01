# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.Moderation do
  use Ecto.Migration

  # Bans, timeouts and a moderation log (ADR 0034).
  def change do
    alter table(:memberships) do
      # Until then the member reads but cannot write, react or join voice.
      add :timed_out_until, :utc_datetime
    end

    create table(:community_bans, primary_key: false) do
      add :id, :binary_id, primary_key: true

      add :community_id, references(:communities, type: :binary_id, on_delete: :delete_all),
        null: false

      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false
      add :banned_by_id, references(:users, type: :binary_id, on_delete: :nilify_all)
      add :reason, :text
      timestamps(type: :utc_datetime, updated_at: false)
    end

    create unique_index(:community_bans, [:community_id, :user_id])

    # Kept for 90 days (Nosilence.Retention), seen by moderators and the owner.
    create table(:moderation_actions, primary_key: false) do
      add :id, :binary_id, primary_key: true

      add :community_id, references(:communities, type: :binary_id, on_delete: :delete_all),
        null: false

      add :actor_id, references(:users, type: :binary_id, on_delete: :nilify_all)
      add :target_id, references(:users, type: :binary_id, on_delete: :nilify_all)
      # remove, ban, unban, timeout, end_timeout
      add :action, :string, null: false
      add :reason, :text
      # e.g. the timeout's end, or how many messages a ban deleted
      add :details, :map, null: false, default: %{}
      # Microseconds: the log keeps the order of actions within a second.
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end

    create index(:moderation_actions, [:community_id, :inserted_at])
    create index(:moderation_actions, [:inserted_at])
  end
end
