# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.CommunityStickers do
  use Ecto.Migration

  # A community's stickers (ADR 0065) are kept like its emoji (ADR 0038), in
  # the same table: the picture encrypted in the store, its name and key
  # sealed. `kind` tells them apart; every emoji so far is an emoji.
  def change do
    alter table(:community_emoji) do
      add :kind, :string, null: false, default: "emoji"
    end

    create index(:community_emoji, [:community_id, :kind])
  end
end
