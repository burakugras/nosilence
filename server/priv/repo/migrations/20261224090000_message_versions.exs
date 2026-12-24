# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.MessageVersions do
  use Ecto.Migration

  # Edit history (ADR 0122): what a message said before each edit, sealed as
  # it was. It goes with the message.
  def change do
    create table(:message_versions, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :message_id, references(:messages, type: :binary_id, on_delete: :delete_all)

      add :conversation_message_id,
          references(:conversation_messages, type: :binary_id, on_delete: :delete_all)

      add :content, :binary, null: false
      add :key_version, :integer, null: false
      # When this version was written, and when an edit replaced it.
      add :written_at, :utc_datetime_usec, null: false
      add :replaced_at, :utc_datetime_usec, null: false
    end

    create constraint(:message_versions, :one_message,
             check: "(message_id IS NULL) <> (conversation_message_id IS NULL)"
           )

    create index(:message_versions, [:message_id], where: "message_id IS NOT NULL")

    create index(:message_versions, [:conversation_message_id],
             where: "conversation_message_id IS NOT NULL"
           )
  end
end
