# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.InboxSeenAt do
  use Ecto.Migration

  # The inbox (ADR 0049): when the user last looked at it, for its badge.
  def change do
    alter table(:users) do
      add :inbox_seen_at, :utc_datetime_usec
    end
  end
end
