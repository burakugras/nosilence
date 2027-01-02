# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Privacy do
  @moduledoc """
  The user's rights over their data (ADR 0009): download everything we hold
  about them, and delete their account.

  Deleting an account removes the user, their sessions and memberships, and
  the communities they own (with everything in them). Their messages in other
  communities stay, shown as from "Deleted user", unless they ask for those to
  be deleted too. Traffic records are kept for their legal retention period.
  """

  use Gettext, backend: NosilenceWeb.Gettext
  alias Nosilence.{Accounts, Communities, Events, Messaging, Repo, TrafficLog, Voice}
  alias Nosilence.Accounts.User

  @doc "What deleting the account would remove, to show before the user confirms."
  def deletion_preview(%User{} = user) do
    %{
      owned_communities: Communities.owned_communities(user),
      needs_password: not is_nil(user.hashed_password)
    }
  end

  @doc """
  Deletes the account. `attrs`: `"confirm_email"`, `"password"` (if the account
  has one), `"delete_messages"` (boolean) and `"hand_over"`: community id =>
  up to three member ids, in order, to offer an owned community to instead of
  deleting it (ADR 0012). `:ok` or `{:error, field}`.
  """
  def delete_account(%User{} = user, attrs) do
    hand_over = if is_map(attrs["hand_over"]), do: attrs["hand_over"], else: %{}

    with :ok <- Accounts.verify_deletion(user, attrs) do
      {handed, owned} =
        Communities.owned_communities(user)
        |> Enum.split_with(&Map.has_key?(hand_over, &1.id))

      member_of = Communities.member_community_ids(user)
      rooms = Communities.voice_rooms_of(user)
      knew = Nosilence.Social.acquaintances(user.id) -- [user.id]

      result =
        Repo.settled(fn ->
          # Offered to the chosen members; ownerless until one of them accepts.
          for %{id: id} <- handed do
            case Nosilence.Communities.Succession.offer_on_account_deletion(
                   user,
                   id,
                   hand_over[id]
                 ) do
              {:ok, _} -> :ok
              {:error, _reason} -> Repo.rollback(:hand_over)
            end
          end

          closed =
            Enum.flat_map(owned, fn %{id: id} ->
              {:ok, %{voice_rooms: rooms}} = Communities.delete_community(user, id)
              rooms
            end)

          for id <- Enum.sort(member_of) do
            case Communities.leave_community(user, id) do
              :ok -> :ok
              # Removed from it a moment ago.
              {:error, :not_found} -> :ok
              # Became its owner a moment ago: who takes over is to be chosen.
              {:error, _} -> Repo.rollback(:hand_over)
            end
          end

          # Their groups go on with a new key they never get (ADR 0031).
          Nosilence.Social.leave_all_groups(user)

          if attrs["delete_messages"] == true do
            Messaging.delete_messages_by(user)
            Nosilence.Social.delete_messages_by(user)
          end

          direct = Nosilence.Social.direct_conversation_ids(user)
          :ok = Nosilence.Attachments.forget_deleted(user)
          :ok = Accounts.delete_user(user)
          # The other person may have gone before (ADR 0195).
          Nosilence.Social.delete_deserted(direct)
          closed
        end)

      case result do
        {:ok, closed_rooms} ->
          after_deletion(user, attrs, member_of, handed, rooms, closed_rooms)
          tell_acquaintances(user, attrs["delete_messages"] == true, knew)

        # Invalid candidates: nothing was deleted.
        {:error, :hand_over} ->
          {:error, :hand_over}
      end
    end
  end

  defp after_deletion(user, attrs, member_of, handed, rooms, closed_rooms) do
    # Open pages in the other communities update at once: the user's messages
    # turn into "Deleted user", or disappear if they asked for that.
    messages_deleted = attrs["delete_messages"] == true

    for id <- member_of do
      Events.broadcast(id, "account_deleted", %{
        user_id: user.id,
        messages_deleted: messages_deleted
      })
    end

    # Outside the transaction: close owned rooms, leave the others, end live connections.
    Voice.close_rooms(closed_rooms)
    for %{id: id} <- handed, do: Events.broadcast(id, "member_removed", %{user_id: user.id})
    Voice.remove_from_rooms(rooms -- closed_rooms, user.id)
    NosilenceWeb.Gateway.Socket.disconnect_user(user.id)
    :ok
  end

  # Friends and whoever they wrote with: the friend goes from their lists, and
  # messages deleted with the account go from their screens too (ADR 0215).
  defp tell_acquaintances(user, messages_deleted, knew) do
    for id <- knew do
      if messages_deleted, do: Events.to_user(id, "messages_gone", %{author_id: user.id})

      Events.to_user(id, "account_deleted", %{
        user_id: user.id,
        messages_deleted: messages_deleted
      })

      Events.to_user(id, "friends_changed", %{})
      Events.to_user(id, "conversation_changed", %{})
    end

    :ok
  end

  @doc "Everything we hold about the user, as one map (served as a JSON download)."
  def export(%User{} = user) do
    %{
      exported_at: DateTime.utc_now(:second),
      about:
        Gettext.with_locale(NosilenceWeb.Gettext, user.locale || "en", fn ->
          gettext(
            "Your Nosilence data. Voice is end-to-end encrypted and never stored, so there is none here."
          )
        end),
      account: Accounts.export_account(user),
      profile: %{
        picture: Nosilence.Profiles.avatar_export(user),
        about_me: user.bio,
        pattern_and_colour: user.look,
        status: user.status,
        status_text: user.status_text,
        status_expires_at: user.status_expires_at
      },
      inbox: %{last_seen: user.inbox_seen_at, group_chats: user.inbox_group_chats},
      # The public half of the call identity key (ADR 0050); its secret is not here.
      call_identity_key: (key = Nosilence.Identity.get(user)) && Base.encode64(key),
      # Whom the user verified, and the key they saw (ADR 0050).
      verified_people:
        for(
          v <- Nosilence.Identity.verifications(user),
          do: %{user_id: v.verified_id, identity_key: Base.encode64(v.identity_key)}
        ),
      memberships: Communities.memberships_of(user),
      messages: Messaging.messages_by(user),
      conversation_messages: Nosilence.Social.messages_by(user),
      reactions: %{
        channel_messages: Nosilence.Reactions.by_user(:channel, user.id),
        conversation_messages: Nosilence.Reactions.by_user(:conversation, user.id)
      },
      poll_votes: %{
        channel_messages: Nosilence.Polls.by_user(:channel, user.id),
        conversation_messages: Nosilence.Polls.by_user(:conversation, user.id)
      },
      friends: Nosilence.Social.list_friends(user),
      read_positions: Messaging.read_states_of(user),
      thread_follows: Nosilence.Threads.follows_of(user.id),
      saved_messages: Nosilence.Saved.ids(user),
      sidebar_pins: Nosilence.SidebarPins.for_export(user),
      scheduled_messages: Nosilence.ScheduledMessages.list(user),
      reminders: Nosilence.Reminders.pending(user),
      notification_settings: Nosilence.NotificationSettings.list(user),
      # Scheduled events the user created or is interested in (ADR 0045).
      events: Nosilence.ScheduledEvents.for_export(user),
      invites_created: Communities.invites_created_by(user),
      # Bans, timeouts and removals by or about the user (ADR 0034, kept 90 days).
      moderation: Nosilence.Moderation.log_about(user),
      reports: Nosilence.Reports.made_by(user),
      traffic_records: TrafficLog.for_user(user.id)
    }
  end
end
