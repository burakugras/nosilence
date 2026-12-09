# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.SlowModeAndWordFilter do
  use Ecto.Migration

  # Automatic moderation (ADR 0053, part 2). Slow mode: the seconds a member
  # waits between messages in a channel (0: off). The word filter: the
  # community's list of words, sealed with its key; the members' apps apply it,
  # the server cannot read it. A message the filter caught is reported once,
  # whoever's app saw it first.
  def change do
    alter table(:channels) do
      add :slow_mode, :integer, null: false, default: 0
    end

    alter table(:communities) do
      add :word_filter, :text
      add :word_filter_version, :integer
    end

    create unique_index(:reports, [:message_id],
             where: "status = 'open' AND category = 'word_filter'",
             name: :reports_open_filtered
           )
  end
end
