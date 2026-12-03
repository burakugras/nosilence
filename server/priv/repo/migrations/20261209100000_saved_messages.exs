# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.SavedMessages do
  use Ecto.Migration

  # Saved messages (ADR 0043): a user's bookmarks, each naming one channel or
  # conversation message. They go with the message (or the account).
  def change do
    create table(:saved_messages, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false
      add :message_id, references(:messages, type: :binary_id, on_delete: :delete_all)

      add :conversation_message_id,
          references(:conversation_messages, type: :binary_id, on_delete: :delete_all)

      timestamps(type: :utc_datetime_usec, updated_at: false)
    end

    create constraint(:saved_messages, :one_message,
             check: "(message_id IS NULL) <> (conversation_message_id IS NULL)"
           )

    create unique_index(:saved_messages, [:user_id, :message_id], where: "message_id IS NOT NULL")

    create unique_index(:saved_messages, [:user_id, :conversation_message_id],
             where: "conversation_message_id IS NOT NULL"
           )

    create index(:saved_messages, [:user_id, :inserted_at])
    create index(:saved_messages, [:message_id])
    create index(:saved_messages, [:conversation_message_id])
  end
end
