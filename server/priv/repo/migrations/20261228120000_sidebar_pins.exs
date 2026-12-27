# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.SidebarPins do
  use Ecto.Migration

  # Channels and conversations a user keeps at the top of their sidebar
  # (ADR 0161), in their own order. They go with the place or the account.
  def change do
    create table(:sidebar_pins, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false
      add :channel_id, references(:channels, type: :binary_id, on_delete: :delete_all)

      add :conversation_id,
          references(:conversations, type: :binary_id, on_delete: :delete_all)

      add :position, :integer, null: false
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end

    create constraint(:sidebar_pins, :one_place,
             check: "(channel_id IS NULL) <> (conversation_id IS NULL)"
           )

    create unique_index(:sidebar_pins, [:user_id, :channel_id])
    create unique_index(:sidebar_pins, [:user_id, :conversation_id])
    # Who has a place pinned, when it is renamed or deleted.
    create index(:sidebar_pins, [:channel_id])
    create index(:sidebar_pins, [:conversation_id])
  end
end
