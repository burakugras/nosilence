# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.MadeOnce do
  use Ecto.Migration

  # The number the user's app gave what it made, to ask again safely (ADR 0198).
  @tables [
    :communities,
    :channels,
    :channel_categories,
    :conversations,
    :community_events,
    :scheduled_messages
  ]

  def change do
    for table <- @tables do
      alter(table(table), do: add(:client_id, :binary_id))
      create unique_index(table, [:client_id], where: "client_id IS NOT NULL")
    end
  end
end
