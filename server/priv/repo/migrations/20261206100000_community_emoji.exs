# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.CommunityEmoji do
  use Ecto.Migration

  # A community's own emoji (ADR 0038). The picture is in the object store,
  # encrypted by the app; its name and key travel sealed with the community's
  # key (`ciphertext`), so the server sees neither. A row without ciphertext is
  # an upload not finished yet (removed after an hour).
  def change do
    create table(:community_emoji, primary_key: false) do
      add :id, :binary_id, primary_key: true

      add :community_id, references(:communities, type: :binary_id, on_delete: :delete_all),
        null: false

      add :created_by_id, references(:users, type: :binary_id, on_delete: :nilify_all)
      # The encrypted picture's size in the store.
      add :bytes, :integer, null: false
      add :ciphertext, :text
      add :key_version, :integer
      timestamps(type: :utc_datetime_usec)
    end

    create index(:community_emoji, [:community_id])
  end
end
