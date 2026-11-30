# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.AddUsernameChangedAt do
  use Ecto.Migration

  def change do
    # When the username last changed (not its first choice): at most once a
    # week (Burak, 2026-11-30).
    alter table(:users) do
      add :username_changed_at, :utc_datetime_usec
    end
  end
end
