# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.Threads do
  use Ecto.Migration

  # Threads (ADR 0040): a thread's replies are channel messages that name the
  # message they hang from (`thread_id`); they stay out of the channel's own
  # flow. A thread's first message that is deleted while others' replies
  # remain becomes an empty shell (`deleted_at`) so the thread is not lost.
  # Followers keep a read position per thread.
  def change do
    alter table(:messages) do
      add :thread_id, references(:messages, type: :binary_id, on_delete: :delete_all)
      add :deleted_at, :utc_datetime_usec
    end

    create index(:messages, [:thread_id, :seq], where: "thread_id IS NOT NULL")

    create table(:thread_follows, primary_key: false) do
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :thread_id, references(:messages, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :following, :boolean, null: false, default: true
      add :last_read_seq, :bigint, null: false, default: 0
      timestamps(type: :utc_datetime_usec, inserted_at: false)
    end

    create index(:thread_follows, [:thread_id])
  end
end
