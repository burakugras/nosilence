# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.Webhooks do
  use Ecto.Migration

  # Webhooks (ADR 0123): outside services post into a channel through a
  # secret link. Their messages are not end-to-end encrypted: the service
  # cannot seal them, so they are kept as text and marked as such.
  def change do
    create table(:webhooks, primary_key: false) do
      add :id, :binary_id, primary_key: true

      add :channel_id, references(:channels, type: :binary_id, on_delete: :delete_all),
        null: false

      add :created_by, references(:users, type: :binary_id, on_delete: :nilify_all)
      add :name, :string, null: false
      # A picture like a profile's (WebP, made by the app), and its version.
      add :avatar, :binary
      add :avatar_version, :integer
      # Only a hash of the secret: the link is shown once.
      add :token_hash, :binary, null: false
      add :last_used_at, :utc_datetime_usec
      timestamps(type: :utc_datetime_usec)
    end

    create index(:webhooks, [:channel_id])

    alter table(:messages) do
      add :webhook_id, references(:webhooks, type: :binary_id, on_delete: :nilify_all)
      # The name it was posted under (the webhook's, or the one the post gave).
      add :webhook_name, :string
      # A simple card (title, description, link, colour), as text.
      add :embed, :map
    end

    drop constraint(:messages, :messages_encryption)

    create constraint(:messages, :messages_encryption,
             check:
               "(encryption = 'community' AND key_version IS NOT NULL) OR " <>
                 "(encryption = 'webhook' AND key_version IS NULL AND webhook_name IS NOT NULL)"
           )
  end
end
