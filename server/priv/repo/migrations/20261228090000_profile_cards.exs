# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.ProfileCards do
  use Ecto.Migration

  # A person's card (ADR 0160): a few words about themselves, and the pattern
  # and colour they chose ("ring.mint"); nil: the ones their id gives.
  def change do
    alter table(:users) do
      add :bio, :string
      add :look, :string
    end
  end
end
