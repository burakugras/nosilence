# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.WhatHolds do
  use Ecto.Migration

  # ADR 0212: a group whose owner left goes to whoever has been in it longest.
  def up do
    execute("""
    UPDATE conversations c
    SET owner_id = (
      SELECT m.user_id FROM conversation_members m
      WHERE m.conversation_id = c.id
      ORDER BY m.inserted_at, m.user_id
      LIMIT 1
    )
    WHERE c.kind = 'group' AND NOT EXISTS (
      SELECT 1 FROM conversation_members m
      WHERE m.conversation_id = c.id AND m.user_id = c.owner_id
    )
    """)
  end

  # Who it was before is not kept.
  def down, do: :ok
end
