# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.WelcomeAndRules do
  use Ecto.Migration

  # The welcome screen (ADR 0125): a community's welcome text and rules, and
  # when each member went through it. Members from before have, in effect.
  def change do
    alter table(:communities) do
      add :welcome, :text
      add :rules, {:array, :text}, null: false, default: []
    end

    alter table(:memberships) do
      add :onboarded_at, :utc_datetime
    end

    execute "UPDATE memberships SET onboarded_at = inserted_at", ""
  end
end
