# ADR 0111: Twenty-first polish round: calls in use

- Status: accepted
- Date: 2026-12-22

## Context

This round used the new calls in conversations (ADR 0110) the way people
would, in both themes: a group call of three, camera and screen sharing, the
voice panel, two calls ringing at once, a call ringing on Home and on a
community page. Four things stood out:

1. A call's line was taken for a message. In Catch up a group with a call
   showed "1 new message" with an empty preview and a Reply button, and the
   app treated a line like a message with no text in its notification and
   message sound.
2. The conversation list did not show that a call was going on.
3. A group call's card said only the group's name under the caller's, which
   read like a second person.
4. The card sat in the top right corner, over the members list and Catch
   up's band.

While testing, a fifth showed: opening the app, or reloading it, while a
call rang for the user showed no card. The server lists the calls going on,
with whom they ring, when the user's topic joins, but the app only used that
list to drop old rings.

## Decision

1. **A call's line is a call everywhere.** Its words come from one place
   (`callLineText`): the conversation, and Catch up, where it shows with the
   handset (green, or turned down and red when missed) and **Open** instead
   of Reply. It plays no message sound: its ring already sounded. Only a
   missed call notifies in the background ("Missed call", "Missed call from
   Ayşe"); an answered one does not. A line with nothing sealed is opened
   with empty text, so Catch up never fails on it.
2. **The conversation list marks a call going on**: a green handset with how
   many are in it, and "2 people in the call" in the row's name for screen
   readers. This was deferred in ADR 0110; the ROADMAP line goes.
3. **A group call's card says so**: "Calling in Weekend" under the caller's
   name, and a small people mark on the caller's picture.
4. **The cards sit in the bottom right**, above the composer and clear of its
   Send button. The header, the members list and Catch up's band stay in
   view; toasts keep the middle.
5. **The calls listed on join ring too**: each call that rings for the user,
   and that this device is not in, gets its card and its sound.

## Consequences

- Tests: unit tests for the list's mark, the group card, the missed-call
  notification, no message sound for a line, and a ring that arrives with
  the join. The `67-calls` e2e scenario checks the mark in the list, and a
  missed call in Catch up with Open and no Reply. It also checks a call that
  rings while the other person's page is reloading.
