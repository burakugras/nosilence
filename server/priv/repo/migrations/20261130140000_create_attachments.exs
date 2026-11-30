# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.CreateAttachments do
  use Ecto.Migration

  def change do
    # One stored (encrypted) file (ADR 0027): who uploaded it, how big it is in
    # the store, and the message it belongs to once sent. A deleted message
    # leaves it unowned; the daily clean-up removes it and its object.
    create table(:attachments, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :uploader_id, references(:users, type: :binary_id, on_delete: :nilify_all)
      add :bytes, :bigint, null: false
      add :message_id, references(:messages, type: :binary_id, on_delete: :nilify_all)

      add :conversation_message_id,
          references(:conversation_messages, type: :binary_id, on_delete: :nilify_all)

      timestamps(type: :utc_datetime_usec, updated_at: false)
    end

    create index(:attachments, [:uploader_id, :inserted_at])
    create index(:attachments, [:message_id])
    create index(:attachments, [:conversation_message_id])

    # What the apps need to show and open them: name, type, size, the key and
    # nonce (until text is end-to-end encrypted, the server can see them).
    alter table(:messages) do
      add :attachments, {:array, :map}, null: false, default: []
    end

    alter table(:conversation_messages) do
      add :attachments, {:array, :map}, null: false, default: []
    end
  end
end
