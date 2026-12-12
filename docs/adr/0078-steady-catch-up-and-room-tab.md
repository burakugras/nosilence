# ADR 0078: A steady Catch up and a room tab that goes to the room

- Status: accepted
- Date: 2026-12-13

## Context

Burak reported three things after the ways-in tour (ADR 0077):

- The account deletion form was squeezed. Since ADR 0055 `.danger-zone` is a
  two-column grid (text left, button right). The deletion form uses the same
  class but holds a heading, two lines, two fields and a button, so the text
  ended up in a column a few pixels wide.
- On Catch up, a card's last message appeared a moment after the card and
  pushed everything below it down.
- In the members column, the call tab ("🔊 room · 2") only switched the tab.
  Away from the room page there was no quick way to the room, and a long room
  name did not fit the tab.

## Decision

- The deletion form keeps one column: text, fields, then the button on its
  own line at the start. The two-column layout stays for the short danger
  zones it was made for.
- While a card's preview is loading, Catch up shows a skeleton line of the
  same height in its place. When the preview arrives it replaces the line and
  fades in (only with `prefers-reduced-motion: no-preference`). Nothing below
  moves.
- The call tab, away from the room page, opens the room as well as showing
  the call list. Its title says "Open <room>". On the room page it only
  switches the tab.
- The tabs are `auto minmax(0, 1fr)`: "Members" keeps its width, the room
  name takes the rest and ends with an ellipsis, and the people count stays
  visible.

## Consequences

- e2e `54-settings-forms` checks the deletion text is wider than 250px and
  the button sits below it.
- e2e `57-steady-catch-up` holds the preview request, checks the skeleton,
  releases it and checks the card's height changes by at most 2px; then it
  joins a call, goes to a text channel and checks the call tab opens the room.
