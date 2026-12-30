# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.SentOnce do
  use Ecto.Migration

  # What people write: how long it may be is counted as a reader counts, in the
  # app (ADR 0196). A column's own limit counts one emoji as up to ten.
  @words [
    users: [:display_name, :bio, :status_text],
    communities: [:name],
    channels: [:name],
    channel_categories: [:name],
    conversations: [:name],
    community_events: [:title, :location],
    webhooks: [:name],
    messages: [:webhook_name],
    reports: [:note]
  ]

  def up do
    for {table, columns} <- @words,
        column <- columns,
        do: execute("ALTER TABLE #{table} ALTER COLUMN #{column} TYPE text")

    # The number the author's app gave a message, to send it again safely.
    for table <- [:messages, :conversation_messages] do
      alter(table(table), do: add(:client_id, :binary_id))

      create unique_index(table, [:author_id, :client_id], where: "client_id IS NOT NULL")
    end
  end

  # The columns stay text: what is in them may be longer than before.
  def down do
    for table <- [:messages, :conversation_messages],
        do: alter(table(table), do: remove(:client_id))
  end
end
