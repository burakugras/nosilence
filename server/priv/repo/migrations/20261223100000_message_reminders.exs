# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.MessageReminders do
  use Ecto.Migration

  # Reminders (ADR 0120): "remind me of this message at …". Each names one
  # channel or conversation message and a time; once due it is fired and
  # shows in the inbox. They go with the message (or the account).
  def change do
    create table(:message_reminders, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false
      add :message_id, references(:messages, type: :binary_id, on_delete: :delete_all)

      add :conversation_message_id,
          references(:conversation_messages, type: :binary_id, on_delete: :delete_all)

      add :remind_at, :utc_datetime_usec, null: false
      add :fired_at, :utc_datetime_usec
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end

    create constraint(:message_reminders, :one_message,
             check: "(message_id IS NULL) <> (conversation_message_id IS NULL)"
           )

    create unique_index(:message_reminders, [:user_id, :message_id],
             where: "message_id IS NOT NULL"
           )

    create unique_index(:message_reminders, [:user_id, :conversation_message_id],
             where: "conversation_message_id IS NOT NULL"
           )

    create index(:message_reminders, [:remind_at], where: "fired_at IS NULL")
    create index(:message_reminders, [:user_id, :fired_at])
  end
end
