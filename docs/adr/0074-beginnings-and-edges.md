# ADR 0074: Beginnings and edges

- Status: accepted
- Date: 2026-12-12

## Context

A second polish tour looked at every screen. Four things looked unfinished:

- A channel's history began with its first message, and an empty channel
  showed only "No messages yet". Nothing said what the place was or that its
  messages are end-to-end encrypted.
- A conversation's history began the same way.
- On a voice room's page (ADR 0071), the right column opened on the call's
  tab. It showed the same people as cards that the table already showed.
- The rail's community list was sized to six whole rows, but it scrolled the
  open community to the middle, so rows showed cut at its edges.

Burak chose this package ("A") over a settings and forms pass.

## Decision

- **`TextChannel` takes an `intro`.** It is shown as the first row of the
  list once nothing older is left to load (`hasMore` is false). In an empty
  place it is shown above "No messages yet". Threads pass none.
- **A channel's start (`ChannelStart`):**
  - a tile in the community's colours (ADR 0072) with `#` or a speaker;
  - "Welcome to #name", what it is, and a line with a lock saying that
    messages are end-to-end encrypted;
  - "Invite people" for moderators, which opens the settings' Invites.
  - A voice room's chat gets a compact version: under the table there is
    little height, so the tile sits beside one line of words, with no button.
- **A conversation's start (`ConversationStart`):** the other person large
  with their @username, or a group's people overlapping (up to four). Below,
  who it is with, and that only the people in it can read it.
- **The room's page shows the members first.** The right column's default
  tab depends on the page as well as the call: the call's tab on other pages,
  as before, and the members on the room's own page. The user's choice is
  kept for each of the two.
- **The rail's edges:**
  - the open community is scrolled to two rows above it, on a row's edge,
    not centred;
  - scrolling snaps to rows (`scroll-snap-type: y proximity`);
  - an edge with more rows past it fades out (a mask).

## Consequences

- The intro is a list item in the messages list, so screen readers count it
  with the messages; it is the first item and has a heading.
- e2e `53-beginnings`:
  - the welcome in an empty channel, Invite people only for the owner;
  - the welcome above the first message;
  - the compact start in the room's chat;
  - the members tab on the room's page, the call's tab elsewhere;
  - no cut row in the rail.
