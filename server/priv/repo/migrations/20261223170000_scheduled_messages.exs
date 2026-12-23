# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.ScheduledMessages do
  use Ecto.Migration

  # Scheduled messages (ADR 0121): sealed by the author's app, they wait here
  # until their time and are then sent as the author. The server keeps the
  # ciphertext, never the text. They go with the place or the account.
  def change do
    create table(:scheduled_messages, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :author_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false
      add :channel_id, references(:channels, type: :binary_id, on_delete: :delete_all)

      add :conversation_id,
          references(:conversations, type: :binary_id, on_delete: :delete_all)

      add :content, :binary, null: false
      add :key_version, :integer, null: false
      # What the send needs beside the ciphertext: blind index, mentions,
      # reply target, thread.
      add :params, :map, null: false, default: %{}
      add :send_at, :utc_datetime_usec, null: false
      # Nil while waiting; "key" until the author's app seals it again;
      # "failed" when it can no longer go (`problem` says why).
      add :held, :string
      add :problem, :string
      timestamps(type: :utc_datetime_usec)
    end

    create constraint(:scheduled_messages, :one_place,
             check: "(channel_id IS NULL) <> (conversation_id IS NULL)"
           )

    create index(:scheduled_messages, [:send_at], where: "held IS NULL")
    create index(:scheduled_messages, [:author_id, :send_at])
  end
end
