# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.FallbackController do
  @moduledoc "Turns `{:error, reason}` from contexts into JSON responses."
  use NosilenceWeb, :controller

  def call(conn, {:error, %Ecto.Changeset{} = changeset}) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(NosilenceWeb.ChangesetJSON.errors(changeset))
  end

  # An id that is none names nothing (`Ecto.UUID.cast/1`).
  def call(conn, :error), do: call(conn, {:error, :not_found})

  def call(conn, {:error, :sending_too_fast, retry_after_ms}),
    do: NosilenceWeb.RateLimited.too_many(conn, retry_after_ms, :message)

  # Slow mode (ADR 0053): the app counts down from `retry_after_ms`.
  def call(conn, {:error, :slow_mode, retry_after_ms}) do
    seconds = max(div(retry_after_ms + 999, 1000), 1)

    conn
    |> put_resp_header("retry-after", Integer.to_string(seconds))
    |> put_status(:too_many_requests)
    |> json(%{
      error:
        ngettext(
          "Slow mode is on. Try again in %{count} second.",
          "Slow mode is on. Try again in %{count} seconds.",
          seconds
        ),
      reason: gettext("Slow mode is on."),
      code: "slow_mode",
      retry_after_ms: retry_after_ms
    })
  end

  def call(conn, {:error, :rate_limited, rule, retry_after_ms}),
    do: NosilenceWeb.RateLimited.too_many(conn, retry_after_ms, rule)

  def call(conn, {:error, :image_too_large}),
    do:
      error(
        conn,
        :request_entity_too_large,
        gettext("The picture is larger than %{kb} KB.",
          kb: div(Nosilence.Profiles.max_avatar_bytes(), 1024)
        )
      )

  def call(conn, {:error, :invalid_image}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("the picture must be a still WebP of at most 256×256")
      )

  def call(conn, {:error, :reaction_limit}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("A message can have at most %{count} different reactions.",
          count: Nosilence.Reactions.max_kinds()
        )
      )

  def call(conn, {:error, :preview_failed}),
    do: error(conn, :unprocessable_entity, gettext("No preview for this link."))

  def call(conn, {:error, :too_many_webhooks}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("A channel can have up to %{count} webhooks.",
          count: Nosilence.Webhooks.max_per_channel()
        )
      )

  def call(conn, {:error, :too_many_communities}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("You can own up to %{count} communities. Hand over or delete one first.",
          count: Nosilence.Communities.most(:owned)
        )
      )

  def call(conn, {:error, :too_many_joined}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("You can be in up to %{count} communities. Leave one first.",
          count: Nosilence.Communities.most(:joined)
        )
      )

  def call(conn, {:error, :too_many_channels}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("A community can have up to %{count} channels.",
          count: Nosilence.Communities.most(:channels)
        )
      )

  def call(conn, {:error, :too_many_invites}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("A community can have up to %{count} active invites. Revoke some first.",
          count: Nosilence.Communities.most(:invites)
        )
      )

  def call(conn, {:error, :too_many_scheduled}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("You can have up to %{count} scheduled messages. Send or remove some first.",
          count: Nosilence.ScheduledMessages.max_pending()
        )
      )

  def call(conn, {:error, :too_many_reminders}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("You can have up to %{count} reminders waiting. Remove some first.",
          count: Nosilence.Reminders.max_pending()
        )
      )

  def call(conn, {:error, :too_many_pinned}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("You can pin up to %{count} places. Take one off first.",
          count: Nosilence.SidebarPins.max()
        )
      )

  def call(conn, {:error, :too_many_saved}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("You can save up to %{count} messages. Remove some first.",
          count: Nosilence.Saved.max()
        )
      )

  def call(conn, {:error, :too_many_events}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("A community can have up to %{count} events. Delete one first.",
          count: Nosilence.ScheduledEvents.max_open()
        )
      )

  def call(conn, {:error, :event_ended}),
    do: error(conn, :unprocessable_entity, gettext("This event has ended."))

  def call(conn, {:error, :event_live}),
    do: error(conn, :unprocessable_entity, gettext("This time is on now: end it instead."))

  def call(conn, {:error, :last_time}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("This is the last time: delete the event instead.")
      )

  def call(conn, {:error, :poll_ended}),
    do: error(conn, :unprocessable_entity, gettext("This poll has ended."))

  def call(conn, {:error, :group_full}),
    do: error(conn, :conflict, gettext("This group is full."))

  # The community's key changed, or a new one is due (ADR 0030): the app
  # fetches the keys (or makes the next one) and sends again.
  def call(conn, {:error, :stale_key}),
    do: error(conn, :conflict, gettext("the community's key has changed"))

  def call(conn, {:error, :pin_limit}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("At most %{count} pinned messages: unpin one first.",
          count: Nosilence.Messaging.max_pins()
        )
      )

  def call(conn, {:error, :too_large}),
    do: error(conn, :request_entity_too_large, gettext("A file can be at most 25 MB."))

  def call(conn, {:error, :too_many_files}),
    do: error(conn, :unprocessable_entity, gettext("A message can carry at most 5 files."))

  def call(conn, {:error, :quota_full}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("Your 2 GB of files is full. Delete some to share more.")
      )

  def call(conn, {:error, :daily_limit}),
    do:
      error(conn, :too_many_requests, gettext("You can upload 500 MB a day. Try again tomorrow."))

  def call(conn, {:error, :emoji_too_large}),
    do: error(conn, :request_entity_too_large, gettext("An emoji picture can be at most 64 KB."))

  def call(conn, {:error, :sound_too_large}),
    do: error(conn, :request_entity_too_large, gettext("A sound can be at most 5 seconds."))

  def call(conn, {:error, :too_many_sounds}),
    do: error(conn, :unprocessable_entity, gettext("A community can have at most 24 sounds."))

  def call(conn, {:error, :too_many_emoji}),
    do: error(conn, :unprocessable_entity, gettext("A community can have at most 50 emoji."))

  def call(conn, {:error, :sticker_too_large}),
    do: error(conn, :request_entity_too_large, gettext("A sticker can be at most 512 KB."))

  def call(conn, {:error, :too_many_stickers}),
    do: error(conn, :unprocessable_entity, gettext("A community can have at most 30 stickers."))

  def call(conn, {:error, :upload_missing}),
    do: error(conn, :unprocessable_entity, gettext("A file did not finish uploading. Try again."))

  def call(conn, {:error, :not_found}), do: error(conn, :not_found, gettext("not found"))
  def call(conn, {:error, :forbidden}), do: error(conn, :forbidden, gettext("not allowed"))

  def call(conn, {:error, :invalid_invite}),
    do: error(conn, :unprocessable_entity, gettext("This invite is invalid or has expired."))

  def call(conn, {:error, {:username_too_soon, next}}) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{
      error: gettext("You can change your username once a week."),
      errors: %{
        username: [
          dgettext("errors", "can change again on %{date}",
            date: Calendar.strftime(next, "%Y-%m-%d")
          )
        ]
      },
      username_changeable_at: next
    })
  end

  def call(conn, {:error, {:invalid, field}}),
    do: error(conn, :unprocessable_entity, gettext("invalid %{field}", field: to_string(field)))

  def call(conn, {:error, :edit_limit}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext("A message can be edited at most %{count} times.",
          count: Nosilence.Messaging.max_edits()
        )
      )

  def call(conn, {:error, {:handover_cooldown, until}}),
    do:
      conn
      |> put_status(:unprocessable_entity)
      |> json(%{
        error:
          gettext("You can hand this community over again after %{time} UTC.",
            time: Calendar.strftime(until, "%Y-%m-%d %H:%M")
          ),
        handover_available_at: until
      })

  # The same answer for unknown, blocked and not-allowed users (ADR 0015).
  def call(conn, {:error, :cannot_request}),
    do:
      error(conn, :unprocessable_entity, gettext("Could not send a friend request to this user."))

  def call(conn, {:error, :nobody_to_review}),
    do:
      error(
        conn,
        :unprocessable_entity,
        gettext(
          "Nobody else runs this community, so nobody could look at this report. You can block them, or leave."
        )
      )

  def call(conn, {:error, :already_reported}),
    do: error(conn, :conflict, gettext("You have already reported this."))

  def call(conn, {:error, :already_friends}),
    do: error(conn, :conflict, gettext("You are already friends."))

  def call(conn, {:error, :too_many_requests}),
    do: error(conn, :too_many_requests, gettext("Too many friend requests. Try again later."))

  def call(conn, {:error, :cannot_message}),
    do: error(conn, :forbidden, gettext("You cannot message this person."))

  def call(conn, {:error, :room_full}),
    do: error(conn, :conflict, gettext("This voice channel is full."))

  def call(conn, {:error, :voice_unavailable}),
    do: error(conn, :service_unavailable, gettext("Voice is unavailable right now."))

  # A timeout (ADR 0034): the apps show its end in the user's own time.
  def call(conn, {:error, :rules_not_accepted}),
    do:
      conn
      |> put_status(:forbidden)
      |> json(%{
        error: gettext("Read and accept this community's rules first."),
        rules_not_accepted: true
      })

  # An announcement channel (ADR 0131): the apps hide the message box anyway.
  def call(conn, {:error, :announcement_only}) do
    conn
    |> put_status(:forbidden)
    |> json(%{
      error: gettext("Only moderators can write in this channel."),
      code: "announcement_only"
    })
  end

  def call(conn, {:error, {:timed_out, until}}) do
    conn
    |> put_status(:forbidden)
    |> json(%{error: gettext("You are timed out in this community."), timed_out_until: until})
  end

  def call(conn, {:error, :already_banned}),
    do: error(conn, :conflict, gettext("They are banned already."))

  def call(conn, {:error, :banned}),
    do: error(conn, :forbidden, gettext("You are banned from this community."))

  defp error(conn, status, message), do: conn |> put_status(status) |> json(%{error: message})
end
