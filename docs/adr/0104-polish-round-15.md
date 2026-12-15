# ADR 0104: Fifteenth polish round: making things

- Status: accepted
- Date: 2026-12-15

## Context

This round covered, in both themes, the places where something is made:
creating a community, adding a category and a channel, planning an event,
making a poll, attaching files, the emoji, GIF and sticker pickers, and
forwarding a message.

Most of it held up. Create or join, the emoji picker and the Forward window
read well. Four things did not:

1. Problems were said far from where they were. An event without a title
   showed "Give the event a title." under the dialog's buttons, often below
   the fold. An empty category name showed its message at the top of the
   Channels section, above the whole channel list. In neither case did the
   focus move.
2. The files waiting under the composer had their size break onto two
   lines ("1 / KB") next to a long name. A picture showed the same file icon
   as a text file, so a wrong picture was not seen until it was sent.
3. A one-day poll made a moment ago said "Ends in 23 hours": hours were
   rounded down.
4. The empty Stickers tab of the GIF picker told even the owner that "its
   owner and moderators add them in its settings", with no way there.

Burak chose all four.

## Decision

1. **A problem shows under its field, which takes the focus.**
   - The event form names the field a problem belongs to (title, place,
     start or end, last day). Its message shows under that field
     (`.field-error`, `role="alert"`). The field gets `aria-invalid` and
     `aria-describedby`, and takes the focus. What the server turns down
     (`starts_at`, `ends_at`, `repeat_until`, `location`) goes under its
     field the same way. Other failures stay at the end of the form.
   - An empty category name is said under the category field, which takes
     the focus. Typing clears it.
   - `useSubmit`, shared by the account forms and the new-channel form,
     focuses the first field marked wrong in the form that was sent.
   - Every field marked `aria-invalid` gets a red frame, with a red ring
     when focused.
2. **Waiting files.** `PendingFiles` draws the list. A picture shows as a
   24 px thumbnail. Its object URL is made in a ref callback and released
   in the ref's cleanup, so it lives exactly as long as the element. The
   size never wraps.
3. **Poll time left** rounds hours to the nearest whole hour, and from 24
   on says days (also rounded). A day-long poll just made says "1 day".
4. **An empty Stickers tab** shows "Add stickers" to those who can moderate
   the community. It closes the picker and opens the community settings at
   Stickers (`openCommunitySettings(id, 'stickers')`, ADR 0103). Members
   still read who adds them.

## Consequences

- Moving the focus to a wrong field also helps a screen reader. The
  message is read as the field's description.
- The focus moves only after a send, never while typing.
- New tests:
  - unit: `events.test.tsx` (the field message and the server's field);
  - unit: `ChannelsSection.test.tsx` (empty category);
  - unit: `useSubmit.test.tsx` (focus on the first wrong field);
  - unit: `PendingFiles.test.tsx` (the thumbnail and its release);
  - unit: `stickers.test.tsx` (Add stickers only for moderators);
  - unit: `polls.test.ts` (rounding);
  - end to end: `64-making`, which checks all four in the app.
