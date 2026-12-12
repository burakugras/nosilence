# ADR 0073: Small touches

- Status: accepted
- Date: 2026-12-12

## Context

The polish tour after ADR 0068 listed a "small touches" package: buttons
that react when pressed, panels that slide in, pages that fade in, and a
message's time on hover. The app already showed a grouped message's time on
hover, but only on hover: reached by keyboard, a row showed its tools and not
its time.

## Decision

All motion is inside `prefers-reduced-motion: no-preference`, as in
ADR 0068. Everything moves with the `scale` and `translate` properties, not
`transform`, so parts that already use a transform keep it.

- **A press.** Buttons sink to 95 % while held, over 80 ms. This covers plain
  (primary) buttons, `secondary`, `danger`, icon buttons and the room, lobby,
  event and voice message buttons. It leaves out buttons that look like text
  or rows, such as link buttons, names, mentions and list rows, where a
  shrink would look like a jump.
- **Panels slide in.** The members column, the search, saved and inbox
  panels, and a thread slide 16 px in from their edge while they fade in,
  over 200 ms.
- **Pages fade in.** A channel's messages, its empty state and any scrolling
  page (the lobby, Home, Friends) fade in 6 px up, over 180 ms, below a
  header that stays still. Channels mount anew on each visit (`key` is the
  channel), so this needs no route code.
- **A message's time** fades in. It shows when the row is reached by keyboard
  as well as on hover, and then the pinned mark gives way to it as it does on
  hover.

## Consequences

- Closing a panel is instant. A slide out needs the panel to stay mounted
  until its animation ends, in four places. The gain is small against that.
- Found while testing, not changed here: a grouped row with nothing
  focusable in it (no link, no mention) cannot show its tools by keyboard,
  since they are `display: none` until the row has focus. Moved to the
  ROADMAP's Deferred table: it needs a keyboard way through the list
  (roving focus), not tab stops on every message's tools.
- e2e `52-small-touches`:
  - a pressed button sinks and comes back;
  - the members column slides in and the messages fade in;
  - a grouped message's time hides, then shows by keyboard;
  - with reduced motion, nothing moves.
