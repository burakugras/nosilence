# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.RepeatingEvents do
  use Ecto.Migration

  # Repeating events (ADR 0066): one row per series, moved to its next time
  # when a time ends. `series_start` is the first time, which the rule follows
  # in `time_zone` (its wall clock, so summer time does not move it).
  def change do
    alter table(:community_events) do
      add :repeat, :string
      add :time_zone, :string
      add :series_start, :utc_datetime
      add :repeat_until, :date
    end
  end
end
