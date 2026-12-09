# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.SoundEffects do
  use Ecto.Migration

  # Sound effects in calls (ADR 0052): the owner can turn them off for the community.
  def change do
    alter table(:communities) do
      add :sound_effects, :boolean, null: false, default: true
    end
  end
end
