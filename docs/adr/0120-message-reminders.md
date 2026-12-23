# ADR 0120: Reminders on messages

- Status: accepted
- Date: 2026-12-23

## Context

People save messages to come back to (ADR 0058), but a saved message waits
until they think to look. "Remind me about this tomorrow" was missing: a
bill due on Friday, a game night plan, a question to answer after work.

Burak asked for reminders and scheduled messages as two pull requests,
reminders first, and chose:

- The reminder lives on the server, so it fires on every device and while
  the app is closed.
- It arrives in the inbox, under its own filter, and as a notification.
- Ready choices plus a time of one's own.

Scheduled messages come next, in their own ADR.

## Decision

**What the server keeps.** A row in `message_reminders`: who, which message
(a channel message or a conversation message, exactly one), when, and when
it fired. Never the text: the message stays sealed, and the client opens
it the way it opens any other. Deleting the message deletes the reminder.

- One reminder per person and message. Setting another time moves it.
- The time must be in the future and at most a year ahead.
- At most 100 waiting per person (`422`, "You can have up to 100 reminders
  waiting. Remove some first.").
- Only a message the person can read can get a reminder. One they can no
  longer read (left the community, lost the channel) drops out of the inbox.

**When it fires.** `Nosilence.Reminders.Worker` checks every 15 seconds and
marks due rows as fired in one update. Each fired row sends the person
`reminder_due` (with where the message is, for the notification) and
`inbox_new`. A reminder is late by at most 15 seconds, which is fine for
something set minutes to months ahead.

**API.** `GET /api/reminders` (the waiting ones), `PUT /api/reminders`
(`kind`, `id`, `at` in ISO 8601), `DELETE /api/reminders`. Every change
sends `reminders_changed` to the person, so their other devices follow.
Browsers send milliseconds; the server widens them to microseconds.

**In the message list.**

- A clock in the message tools, "Remind me" or, with one set, "Change
  reminder". It opens a small panel: In 20 minutes, In 1 hour, In 3 hours,
  Tomorrow (09:00), Next week (Monday 09:00), each with the time it means,
  and "Pick a time" with a date and time field.
- With a reminder set the panel opens with "Reminder tomorrow 09:00" and
  "Cancel reminder".
- The message shows an amber clock with the time next to its own time
  (the day too when it is not today), and only the clock on a follow-on
  line. Like the saved mark.
- Setting it is shown at once and undone if the server refuses.

**In the inbox.** A sixth filter, "Reminders". A fired reminder is an item
like a mention, sorted by when it fired, counted in the badge until the
inbox is seen, and kept 30 days. Clicking it opens the message.

**Notification.** "Reminder", with "#general in Club" or the conversation's
name. Unlike other notifications it shows even when the window is focused:
the person asked for it.

**A popover that keeps its place.** The message tools hide when the pointer
leaves the message, and the panel moved to the corner of the window when
"Pick a time" grew it. `Popover` now keeps the anchor's last box when the
anchor has none.

## Consequences

- The server knows which messages a person wants to come back to and when,
  not what they say. Like saved messages.
- The worker is one more timer, off in tests; tests call `Reminders.tick/0`.
- Scheduled messages (next PR) reuse the worker pattern and the time
  choices.
