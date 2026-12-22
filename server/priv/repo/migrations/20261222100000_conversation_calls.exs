# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.ConversationCalls do
  use Ecto.Migration

  # A call in a conversation leaves a line in it (ADR 0110): who started it,
  # how long it lasted, or that nobody answered. The server runs the call, so
  # it writes this line itself; such a message has no content at all, and only
  # such a message may be unsealed.
  def up do
    alter table(:conversation_messages) do
      add :call, :map
    end

    drop constraint(:conversation_messages, :conversation_messages_encryption)

    create constraint(:conversation_messages, :conversation_messages_encryption,
             check:
               "(encryption = 'conversation' AND key_version IS NOT NULL AND call IS NULL) OR " <>
                 "(encryption = 'call' AND call IS NOT NULL AND octet_length(content) = 0)"
           )
  end

  def down do
    execute "DELETE FROM conversation_messages WHERE call IS NOT NULL"
    drop constraint(:conversation_messages, :conversation_messages_encryption)

    create constraint(:conversation_messages, :conversation_messages_encryption,
             check: "encryption = 'conversation' AND key_version IS NOT NULL"
           )

    alter table(:conversation_messages) do
      remove :call
    end
  end
end
