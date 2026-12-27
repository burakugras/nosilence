# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.CommunityPictures do
  use Ecto.Migration

  # A community's picture (ADR 0159): WebP, made by the owner's app. Kept
  # apart from `communities`, which is read far more often than the picture.
  def change do
    create table(:community_pictures, primary_key: false) do
      add :community_id, references(:communities, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :image, :binary, null: false
      timestamps(type: :utc_datetime)
    end

    alter table(:communities) do
      add :picture_version, :integer
    end
  end
end
