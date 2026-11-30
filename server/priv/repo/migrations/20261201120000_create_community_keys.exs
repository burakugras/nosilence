# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.CreateCommunityKeys do
  use Ecto.Migration

  def change do
    # A community's message keys (ADR 0030): version 1, 2, ... A member's app
    # makes each one; the server never sees a key, only who made it.
    create table(:community_keys, primary_key: false) do
      add :community_id, references(:communities, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :version, :integer, primary_key: true
      add :created_by, references(:users, type: :binary_id, on_delete: :nilify_all)
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end

    # One key version sealed to one member's account key (ADR 0029), signed by
    # the member who sealed it. `recipient_public_key`: the key it was sealed
    # to, so a member who started over with new keys gets it sealed again.
    create table(:community_key_envelopes, primary_key: false) do
      add :community_id, :binary_id, primary_key: true

      add :version,
          references(:community_keys,
            column: :version,
            type: :integer,
            with: [community_id: :community_id],
            match: :full,
            on_delete: :delete_all
          ),
          primary_key: true

      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :sealed, :binary, null: false
      add :signature, :binary, null: false
      add :sealed_by, references(:users, type: :binary_id, on_delete: :nilify_all)
      add :recipient_public_key, :binary, null: false
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end

    create index(:community_key_envelopes, [:user_id])

    # Someone left or was removed: the next message goes with a new key.
    alter table(:communities) do
      add :key_rotation_needed, :boolean, null: false, default: false
    end

    # Encrypted channel messages: `content` holds the ciphertext, sealed with
    # this key version; `search_tokens` is the blind index (keyed fingerprints
    # of word starts, made by the author's app) that search matches.
    alter table(:messages) do
      add :key_version, :integer
      add :search_tokens, {:array, :string}, null: false, default: []
    end

    create index(:messages, [:search_tokens], using: :gin)
  end
end
