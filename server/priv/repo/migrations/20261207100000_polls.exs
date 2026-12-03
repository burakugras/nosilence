# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.Polls do
  use Ecto.Migration

  # Polls (ADR 0039): the question and the options are inside the sealed
  # message; the message keeps only how many options there are, whether more
  # than one may be picked and when it ends. Votes are plain: who picked
  # which option number.
  def change do
    alter table(:messages) do
      add :poll, :map
    end

    alter table(:conversation_messages) do
      add :poll, :map
    end

    create table(:message_poll_votes, primary_key: false) do
      add :message_id, references(:messages, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :option, :smallint, primary_key: true
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end

    create table(:conversation_message_poll_votes, primary_key: false) do
      add :message_id,
          references(:conversation_messages, type: :binary_id, on_delete: :delete_all),
          primary_key: true

      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :option, :smallint, primary_key: true
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end
  end
end
