# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.Inbox do
  use Ecto.Migration

  # The inbox (ADR 0049): when the user last looked at it, for its badge, and
  # whether group chats come in too.
  def change do
    alter table(:users) do
      add :inbox_seen_at, :utc_datetime_usec
      add :inbox_group_chats, :boolean, null: false, default: true
    end
  end
end
