# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.CommunityColor do
  use Ecto.Migration

  # A community's colour (ADR 0072): one name from a fixed palette, chosen by
  # the owner; nil keeps the colour picked by its id.
  def change do
    alter table(:communities) do
      add :color, :string
    end
  end
end
