# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.AddReplyTo do
  use Ecto.Migration

  def change do
    # The message a message answers (ADR 0021). No foreign key on purpose: when
    # the original is deleted the reply keeps pointing at it, so the app can say
    # "Original message was deleted" instead of losing that it was a reply.
    alter table(:messages) do
      add :reply_to_id, :binary_id
    end

    alter table(:conversation_messages) do
      add :reply_to_id, :binary_id
    end
  end
end
