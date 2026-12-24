# ADR 0118: Group posts

- Status: accepted
- Date: 2026-12-23

## Context

This is the second part of the gamer identity work, after "Playing now"
(ADR 0117). A group post asks "who plays with me?". It names a game, a group
size and a time. People join it until it is full.

A poll (ADR 0039) already does most of this. It is a message with a few
server-side fields, sealed text, one vote per person, an advisory lock, live
`poll_changed` events and an end time. A group post is built on it, not
beside it.

## Decision

**A poll of one option (`kind: "lfg"`).**

- The message's `poll` map holds `kind`, `size`, `starts_at`, `ends_at` and
  `ended_at`.
- Joining is a vote for option 0. Leaving is a vote for nothing.
- The game is the message's sealed text. The note is sealed as the one option
  and opens as `choices[0]`. The server sees the size and the times, never the
  game or the note.
- The poll's summary adds `joined`: who joined, first come first. The screens
  keep that order (`withMyChoice` adds or removes the user).

**The size counts the author: 2 to 10, shown as "2/4" (Burak's choice).**

- The author is in the group and cannot vote on it.
- Joining checks the size inside the poll's lock. A join past the size rolls
  back with `:group_full`, which is a 409 "This group is full.". Two people
  taking the last place at once cannot both get it.
- Leaving opens a place again.

**Now, or a time up to a week ahead; closed two hours after the start
(Burak's choice).**

- `starts_at` is null for "now". A time given less than a minute in the past
  counts as now.
- `ends_at` is two hours after the start.
- The author, or someone who may delete any message, can close it sooner.
- A post that has ended takes no joins.

**In channels and group chats, not in a direct conversation (Burak's
choice).**

- A post in a direct conversation is refused (`invalid poll`).
- The composer shows its gamepad button only where a post can go.

**The author hears of joins in the inbox, under Groups (Burak's choice).**

- A new filter, `groups`, with a new item kind, `group`.
- There is one item per post someone joined. It is ordered by the post and
  unread when someone joined after the user last looked.
- The item shows the last joiner's face and name, "joined · 2/4" or
  "joined · full 4/4", short so the name keeps its room.
- With five filters, "Missed calls" is now "Calls" (the item still says
  "Missed call"), and the filter buttons do not wrap. It also keeps the last three
  joiners and the count.
- A join sends `inbox_new` to the author unless the author blocked the
  joiner. The inbox count adds joins since the user last looked.

**The card.**

- It shows the game as a heading, the note, and when: "Starts today at
  21:00", "On now · closes in 1 h 20 min" or "Closed".
- Each place gets a seat: faces for those in it (the author first, named as
  the one who posted it) and dashed rings for the open places.
- The buttons are Join, Leave, Full and Close the group. Green follows the
  game line (ADR 0117), and a closed post turns grey.
- The dialog fills the game from "Playing now" when there is one.
- The card (and a poll's, the same frame) has room above and below inside
  its message's row, 6 and 8 px, so the row's hover tint frames it instead
  of ending at its edge (Burak, 2026-12-24).

## Consequences

- A group post cannot be edited, as a poll cannot.
- Tests:
  - Server: `polls_test.exs` (kept fields and refusals, joining up to the
    size, concurrent joins never past it, no direct conversations) and
    `inbox_test.exs` (the Groups item, badge, unread and seen).
  - Client: `groups.test.tsx` (state, when, draft problems, join order, the
    card).
  - E2E: the `70-groups` scenario.
