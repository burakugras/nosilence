# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.ConversationKeys do
  use Ecto.Migration

  # End-to-end encrypted conversations (ADR 0031). The message keys of
  # communities (ADR 0030) and of conversations live in one pair of tables;
  # each key version belongs to exactly one of them. After this, no message
  # is plain text: the server's own text search goes.
  def up do
    create table(:key_versions, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :community_id, references(:communities, type: :binary_id, on_delete: :delete_all)
      add :conversation_id, references(:conversations, type: :binary_id, on_delete: :delete_all)
      add :version, :integer, null: false
      add :created_by, references(:users, type: :binary_id, on_delete: :nilify_all)
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end

    create constraint(:key_versions, :key_versions_one_place,
             check: "(community_id IS NULL) <> (conversation_id IS NULL)"
           )

    create unique_index(:key_versions, [:community_id, :version],
             where: "community_id IS NOT NULL"
           )

    create unique_index(:key_versions, [:conversation_id, :version],
             where: "conversation_id IS NOT NULL"
           )

    create table(:key_envelopes, primary_key: false) do
      add :key_id, references(:key_versions, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :sealed, :binary, null: false
      add :signature, :binary, null: false
      add :sealed_by, references(:users, type: :binary_id, on_delete: :nilify_all)
      add :recipient_public_key, :binary, null: false
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end

    create index(:key_envelopes, [:user_id])

    # The communities' keys move over unchanged.
    execute """
    INSERT INTO key_versions (id, community_id, version, created_by, inserted_at)
    SELECT gen_random_uuid(), community_id, version, created_by, inserted_at FROM community_keys
    """

    execute """
    INSERT INTO key_envelopes
      (key_id, user_id, sealed, signature, sealed_by, recipient_public_key, inserted_at)
    SELECT k.id, e.user_id, e.sealed, e.signature, e.sealed_by, e.recipient_public_key,
           e.inserted_at
    FROM community_key_envelopes e
    JOIN key_versions k ON k.community_id = e.community_id AND k.version = e.version
    """

    drop table(:community_key_envelopes)
    drop table(:community_keys)

    alter table(:conversations) do
      add :key_rotation_needed, :boolean, null: false, default: false
    end

    alter table(:conversation_messages) do
      add :key_version, :integer
      add :search_tokens, {:array, :string}, null: false, default: []
    end

    create index(:conversation_messages, [:search_tokens], using: :gin)

    # Plain messages (development data only) go; only sealed ones are accepted.
    execute "DELETE FROM conversation_messages WHERE encryption = 'none'"
    execute "DELETE FROM messages WHERE encryption = 'none'"

    drop constraint(:messages, :messages_encryption)

    create constraint(:messages, :messages_encryption,
             check: "encryption = 'community' AND key_version IS NOT NULL"
           )

    create constraint(:conversation_messages, :conversation_messages_encryption,
             check: "encryption = 'conversation' AND key_version IS NOT NULL"
           )

    # The server no longer reads any text: its word index goes (ADR 0025).
    for table <- ["messages", "conversation_messages"] do
      execute "DROP TRIGGER #{table}_search ON #{table}"

      alter table(table) do
        remove :search
      end
    end

    execute "DROP FUNCTION nosilence_set_search()"
    execute "DROP FUNCTION nosilence_search_vector(bytea, text)"
  end

  def down do
    raise Ecto.MigrationError,
          "messages are end-to-end encrypted since this migration; plain text cannot come back"
  end
end
