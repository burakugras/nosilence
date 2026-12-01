# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.ChannelCategories do
  use Ecto.Migration

  # Channel categories (ADR 0036). Every community gets the two groups it
  # showed until now, "Text channels" and "Voice channels", with its channels
  # in them, so nothing looks different until the owner changes it.
  def up do
    create table(:channel_categories, primary_key: false) do
      add :id, :binary_id, primary_key: true

      add :community_id, references(:communities, type: :binary_id, on_delete: :delete_all),
        null: false

      add :name, :string, null: false
      add :position, :integer, null: false, default: 0
      timestamps(type: :utc_datetime)
    end

    create index(:channel_categories, [:community_id])

    alter table(:channels) do
      # No category: the channel is shown above all categories.
      add :category_id, references(:channel_categories, type: :binary_id, on_delete: :nilify_all)
    end

    create index(:channels, [:category_id])

    execute """
    INSERT INTO channel_categories (id, community_id, name, position, inserted_at, updated_at)
    SELECT gen_random_uuid(), c.id, g.name, g.position, now(), now()
    FROM communities c
    CROSS JOIN (VALUES ('Text channels', 1), ('Voice channels', 2)) AS g(name, position)
    """

    execute """
    UPDATE channels ch SET category_id = cat.id
    FROM channel_categories cat
    WHERE cat.community_id = ch.community_id
      AND cat.name = CASE ch.kind WHEN 'text' THEN 'Text channels' ELSE 'Voice channels' END
    """
  end

  def down do
    alter table(:channels) do
      remove :category_id
    end

    drop table(:channel_categories)
  end
end
