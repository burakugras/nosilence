# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.FallbackController do
  @moduledoc "Turns `{:error, reason}` from contexts into JSON responses."
  use NosilenceWeb, :controller

  def call(conn, {:error, %Ecto.Changeset{} = changeset}) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(NosilenceWeb.ChangesetJSON.errors(changeset))
  end

  def call(conn, {:error, :sending_too_fast, retry_after_ms}),
    do: NosilenceWeb.RateLimited.too_many(conn, retry_after_ms, :message)

  # Slow mode (ADR 0053): the app counts down from `retry_after_ms`.
  def call(conn, {:error, :slow_mode, retry_after_ms}) do
    seconds = max(div(retry_after_ms + 999, 1000), 1)

    conn
    |> put_resp_header("retry-after", Integer.to_string(seconds))
    |> put_status(:too_many_requests)
    |> json(%{
      error: "Slow mode is on. Try again in #{seconds} seconds.",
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
        "the picture is larger than #{div(Nosilence.Profiles.max_avatar_bytes(), 1024)} KB"
      )

  def call(conn, {:error, :invalid_image}),
    do: error(conn, :unprocessable_entity, "the picture must be a still WebP of at most 256×256")

  def call(conn, {:error, :reaction_limit}),
    do:
      error(
        conn,
        :unprocessable_entity,
        "a message can have at most #{Nosilence.Reactions.max_kinds()} different reactions"
      )

  def call(conn, {:error, :preview_failed}),
    do: error(conn, :unprocessable_entity, "No preview for this link.")

  def call(conn, {:error, :too_many_saved}),
    do:
      error(
        conn,
        :unprocessable_entity,
        "You can save up to #{Nosilence.Saved.max()} messages. Remove some first."
      )

  def call(conn, {:error, :too_many_events}),
    do:
      error(
        conn,
        :unprocessable_entity,
        "A community can have up to #{Nosilence.ScheduledEvents.max_open()} events. Delete one first."
      )

  def call(conn, {:error, :event_ended}),
    do: error(conn, :unprocessable_entity, "This event has ended.")

  def call(conn, {:error, :event_live}),
    do: error(conn, :unprocessable_entity, "This time is on now: end it instead.")

  def call(conn, {:error, :last_time}),
    do: error(conn, :unprocessable_entity, "This is the last time: delete the event instead.")

  def call(conn, {:error, :poll_ended}),
    do: error(conn, :unprocessable_entity, "This poll has ended.")

  # The community's key changed, or a new one is due (ADR 0030): the app
  # fetches the keys (or makes the next one) and sends again.
  def call(conn, {:error, :stale_key}),
    do: error(conn, :conflict, "the community's key has changed")

  def call(conn, {:error, :pin_limit}),
    do:
      error(
        conn,
        :unprocessable_entity,
        "at most #{Nosilence.Messaging.max_pins()} pinned messages; unpin one first"
      )

  def call(conn, {:error, :too_large}),
    do: error(conn, :request_entity_too_large, "A file can be at most 25 MB.")

  def call(conn, {:error, :too_many_files}),
    do: error(conn, :unprocessable_entity, "A message can carry at most 5 files.")

  def call(conn, {:error, :quota_full}),
    do:
      error(conn, :unprocessable_entity, "Your 2 GB of files is full. Delete some to share more.")

  def call(conn, {:error, :daily_limit}),
    do: error(conn, :too_many_requests, "You can upload 500 MB a day. Try again tomorrow.")

  def call(conn, {:error, :emoji_too_large}),
    do: error(conn, :request_entity_too_large, "An emoji picture can be at most 64 KB.")

  def call(conn, {:error, :sound_too_large}),
    do: error(conn, :request_entity_too_large, "A sound can be at most 5 seconds.")

  def call(conn, {:error, :too_many_sounds}),
    do: error(conn, :unprocessable_entity, "A community can have at most 24 sounds.")

  def call(conn, {:error, :too_many_emoji}),
    do: error(conn, :unprocessable_entity, "A community can have at most 50 emoji.")

  def call(conn, {:error, :sticker_too_large}),
    do: error(conn, :request_entity_too_large, "A sticker can be at most 512 KB.")

  def call(conn, {:error, :too_many_stickers}),
    do: error(conn, :unprocessable_entity, "A community can have at most 30 stickers.")

  def call(conn, {:error, :upload_missing}),
    do: error(conn, :unprocessable_entity, "A file did not finish uploading. Try again.")

  def call(conn, {:error, :not_found}), do: error(conn, :not_found, "not found")
  def call(conn, {:error, :forbidden}), do: error(conn, :forbidden, "not allowed")

  def call(conn, {:error, :invalid_invite}),
    do: error(conn, :unprocessable_entity, "This invite is invalid or has expired.")

  def call(conn, {:error, {:username_too_soon, next}}) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{
      error: "You can change your username once a week.",
      errors: %{username: ["can change again on #{Calendar.strftime(next, "%Y-%m-%d")}"]},
      username_changeable_at: next
    })
  end

  def call(conn, {:error, {:invalid, field}}),
    do: error(conn, :unprocessable_entity, "invalid #{field}")

  def call(conn, {:error, :edit_limit}),
    do:
      error(
        conn,
        :unprocessable_entity,
        "a message can be edited at most #{Nosilence.Messaging.max_edits()} times"
      )

  def call(conn, {:error, {:handover_cooldown, until}}),
    do:
      conn
      |> put_status(:unprocessable_entity)
      |> json(%{
        error: "you can hand this community over again after #{DateTime.to_iso8601(until)}",
        handover_available_at: until
      })

  # The same answer for unknown, blocked and not-allowed users (ADR 0015).
  def call(conn, {:error, :cannot_request}),
    do: error(conn, :unprocessable_entity, "Could not send a friend request to this user.")

  def call(conn, {:error, :already_reported}),
    do: error(conn, :conflict, "You have already reported this.")

  def call(conn, {:error, :already_friends}),
    do: error(conn, :conflict, "You are already friends.")

  def call(conn, {:error, :too_many_requests}),
    do: error(conn, :too_many_requests, "Too many friend requests. Try again later.")

  def call(conn, {:error, :cannot_message}),
    do: error(conn, :forbidden, "You cannot message this person.")

  def call(conn, {:error, :room_full}), do: error(conn, :conflict, "This voice channel is full.")

  def call(conn, {:error, :voice_unavailable}),
    do: error(conn, :service_unavailable, "Voice is unavailable right now.")

  # A timeout (ADR 0034): the apps show its end in the user's own time.
  def call(conn, {:error, {:timed_out, until}}) do
    conn
    |> put_status(:forbidden)
    |> json(%{error: "You are timed out in this community.", timed_out_until: until})
  end

  def call(conn, {:error, :banned}),
    do: error(conn, :forbidden, "You are banned from this community.")

  defp error(conn, status, message), do: conn |> put_status(status) |> json(%{error: message})
end
