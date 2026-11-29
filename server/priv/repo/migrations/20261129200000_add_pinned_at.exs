# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.AddPinnedAt do
  use Ecto.Migration

  def change do
    # When a message was pinned (ADR 0023); null when it is not.
    alter table(:messages) do
      add :pinned_at, :utc_datetime_usec
    end

    alter table(:conversation_messages) do
      add :pinned_at, :utc_datetime_usec
    end

    create index(:messages, [:channel_id, :pinned_at], where: "pinned_at IS NOT NULL")

    create index(:conversation_messages, [:conversation_id, :pinned_at],
             where: "pinned_at IS NOT NULL"
           )
  end
end
