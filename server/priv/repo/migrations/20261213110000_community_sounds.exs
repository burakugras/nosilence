# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.CommunitySounds do
  use Ecto.Migration

  # A community's own sound effects (ADR 0052, part 2), like its emoji (ADR
  # 0038): the sound is in the object store, encrypted by the app; its name,
  # emoji and key travel sealed with the community's key (`ciphertext`), so the
  # server sees none of them. A row without ciphertext is an upload not
  # finished yet (removed after an hour).
  def change do
    create table(:community_sounds, primary_key: false) do
      add :id, :binary_id, primary_key: true

      add :community_id, references(:communities, type: :binary_id, on_delete: :delete_all),
        null: false

      add :created_by_id, references(:users, type: :binary_id, on_delete: :nilify_all)
      # The encrypted sound's size in the store.
      add :bytes, :integer, null: false
      add :ciphertext, :text
      add :key_version, :integer
      timestamps(type: :utc_datetime_usec)
    end

    create index(:community_sounds, [:community_id])
  end
end
