# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.MessagesWithFilesIndex do
  use Ecto.Migration

  # The media gallery (ADR 0162) pages through the messages with files of one
  # place, the newest first: few of all messages, so a small partial index.
  def change do
    create index(:messages, [:channel_id, :seq],
             where: "cardinality(attachments) > 0",
             name: :messages_with_files
           )

    create index(:conversation_messages, [:conversation_id, :seq],
             where: "cardinality(attachments) > 0",
             name: :conversation_messages_with_files
           )
  end
end
