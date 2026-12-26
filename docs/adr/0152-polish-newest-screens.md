# ADR 0152: A polish round on the newest screens

- Status: accepted
- Date: 2026-12-26
- Builds on: [ADR 0070](0070-loading-shapes-and-toasts.md) (toasts),
  [ADR 0120](0120-message-reminders.md) (reminders), [ADR 0121](0121-scheduled-messages.md)
  (scheduled messages), [ADR 0122](0122-edit-history.md) (edit history),
  [ADR 0123](0123-webhooks.md) (webhooks), [ADR 0125](0125-welcome-screen.md)
  (the welcome screen)

## Context

A tour of the screens added last (webhooks, statistics, the welcome
screen, announcement channels, reminders, scheduled messages, edit
history, templates) in both themes found five things; Burak chose all of
them.

## Decision

- **Reminders still to come are in the inbox.** The Reminders filter
  showed only reminders that had fired, so one just set looked lost
  ("Nothing here yet"). `GET /api/reminders/upcoming` gives the user's
  reminders not yet due as inbox items (`reminder.fired_at` null, never
  unread), soonest first, on messages they can still read. The filter shows
  them under "Coming up", each with its time and a Cancel button, over the
  due ones (headed "Due" when both are there). They load again when the
  user's reminders change on any device.
- **A toast keeps clear of what opens over the composer.** Toasts sat a
  fixed 136 px over the window's bottom, so with the scheduled messages
  open, "Message scheduled" covered the card it was about. While a toast
  shows, it sits over the composer area's top edge (136 px at the least).
- **The webhook's picture button has a picture icon**, a new `image` icon
  (a frame, a hill, the sun), not the video camera.
- **The overview's parts are named alike:** "Colour" is a heading like
  "Welcome screen", not the small mono label.
- **Edit history says "Current · Today 15:01"** for the version shown, not
  "Now Today 15:01".

## Consequences

- Client tests cover the coming-up list and its cancel, the toast's place
  and the history's label; a server test covers the upcoming list (order,
  only the user's, not fired, not deleted, not outside the community); the
  end-to-end reminders scenario checks a new reminder waits under "Coming up".
