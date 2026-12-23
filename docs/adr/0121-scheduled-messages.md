# ADR 0121: Scheduled messages

- Status: accepted
- Date: 2026-12-23

## Context

The second half of Burak's first idea (reminders were ADR 0120): write a
message now and have it go later. "Game night starts at nine" the evening
before, an announcement for the morning.

Messages are sealed by the author's app (ADR 0030, 0031). The server cannot
read them, so it cannot write or seal one for later. And a place's key
changes after someone leaves: the next message must go with the new
version, which the server enforces (`GroupKeys.sealed/3`).

Burak chose (all recommended):

- If the key changes while a message waits, the author's app seals it
  again. If no app of theirs is open at its time, it waits and goes as soon
  as one opens ("sent late").
- Text, a reply, mentions and a thread. No files or polls.
- Scheduling from a small arrow next to Send.
- The waiting messages in a strip above the composer.

## Decision

**What the server keeps.** A row in `scheduled_messages`: the author, the
channel or conversation, the ciphertext and its key version, what sending
needs beside it (blind index, mentions, reply target, thread), the time,
and whether it is held. Never the text. It goes with the place or the
account. At most 50 per person; a time ahead, within a year
(`Nosilence.FutureTime`, shared with reminders).

Setting one runs the checks a send would where they can run now: the
author may write there (`Messaging.writable_channel/3`,
`Social.writable_conversation/2`), the thread exists, the ciphertext has
the current key.

**Sending.** `Nosilence.ScheduledMessages.Worker` looks every 15 seconds.
Each due row is locked (`FOR UPDATE SKIP LOCKED`) and sent through
`Messaging.send_message/4` or `Social.send_message/4` as the author, with
every usual check, then deleted. "Send now" goes the same way, so the two
never send one twice. Then:

- Slow mode or sending too fast: it waits for the next tick.
- A stale key: held as `"key"`. The author's devices hear
  `scheduled_changed`; the app opens it with the old key, fetches the new
  one, seals it again and puts it back (`PATCH` with the ciphertext only:
  the mentions stay). Its time has passed, so the server sends it at once.
  With an app open this takes seconds.
- Anything else (the author left, the reply or thread is gone, the other
  person blocked them): held as `"failed"` with a `problem`, shown to the
  author, who can edit, move, retry or delete it.
- Sent more than a minute after its time, the author hears
  `scheduled_sent` with `late` and sees "A scheduled message was sent
  late".

**API.** `GET /api/scheduled` (the author's own), `POST /api/scheduled`,
`PATCH /api/scheduled/:id` (a new ciphertext, a new time, or both),
`POST /api/scheduled/:id/send`, `DELETE /api/scheduled/:id`.

**In the app.**

- Send becomes a split pill: Send, and an arrow that opens "Schedule
  message" above it with the reminder's times (in 20 minutes to next
  Monday 09:00) and "Pick a time". The arrow is off while there is nothing
  to send or files are attached ("Only text can be scheduled").
- What is written is checked as a send checks it (length, the word filter),
  scheduled with its reply and mentions, and the composer clears.
- Above the composer, "2 scheduled messages" in an amber pill opens a list:
  the time, the text, and Edit, Change time, Send now, Delete. A held one
  says why.
- The store (`scheduledStore`) follows `scheduled_changed` on every device
  and loads the keys only when it seals or opens one, so a channel's screen
  does not pull them in.

## Consequences

- The server learns that a message will be sent and when, before it is
  sent. Not what it says.
- A held message can wait for days if the author never opens the app. It
  stays in their list and goes when they return.
- Files and polls stay immediate. Scheduling them would mean keeping
  uploads alive until their time.
- Webhooks (Burak, 2026-12-23) come after edit history, the next idea.
