# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.MissingIndexes do
  use Ecto.Migration

  # Foreign keys without an index (ADR 0183): deleting a message, a channel or
  # an account read these tables from end to end, once for each row deleted.
  # Columns that are mostly empty get a partial index.
  def change do
    create index(:messages, [:author_id])
    create index(:messages, [:webhook_id], where: "webhook_id IS NOT NULL")
    create index(:channel_read_states, [:channel_id])
    create index(:message_reminders, [:message_id], where: "message_id IS NOT NULL")

    create index(:message_reminders, [:conversation_message_id],
             where: "conversation_message_id IS NOT NULL"
           )

    create index(:scheduled_messages, [:channel_id], where: "channel_id IS NOT NULL")
    create index(:scheduled_messages, [:conversation_id], where: "conversation_id IS NOT NULL")
    create index(:message_poll_votes, [:user_id])
    create index(:conversation_message_poll_votes, [:user_id])
    create index(:voice_sessions, [:channel_id])
    create index(:voice_sessions, [:user_id])
    create index(:key_envelopes, [:sealed_by])
    create index(:key_versions, [:created_by])
    create index(:invites, [:created_by_id])
    create index(:friendships, [:requested_by_id])
    create index(:conversations, [:owner_id], where: "owner_id IS NOT NULL")
    create index(:community_bans, [:user_id])
    create index(:community_bans, [:banned_by_id])
    create index(:moderation_actions, [:actor_id])
    create index(:moderation_actions, [:target_id])
    create index(:community_events, [:channel_id], where: "channel_id IS NOT NULL")
    create index(:community_events, [:creator_id])
    create index(:membership_changes, [:invite_id], where: "invite_id IS NOT NULL")
    create index(:community_emoji, [:created_by_id])
    create index(:community_sounds, [:created_by_id])
    create index(:reports, [:channel_id], where: "channel_id IS NOT NULL")
    create index(:reports, [:resolved_by_id], where: "resolved_by_id IS NOT NULL")
    create index(:webhooks, [:created_by])
  end
end
