# ADR 0063: Fixes from a design audit of every screen

- Status: accepted
- Date: 2026-12-12

## Context

Every screen was captured in both themes at 1280 and 1920 px wide. A script
in the page reported text past its box or under 11 px, rows not centred,
buttons of mixed heights, and clickable things on top of one another (only
the ones really on top, so panels behind a dialog and rows scrolled out of
sight do not count). The captures were also looked at one by one. Burak chose
to fix what a user sees first (this record). The cleanup of hard-coded values
in `index.css` comes in a separate change.

## Decision

- **Popovers stay inside the window.** `Popover` places itself again when
  its size changes (a `ResizeObserver`), not only when it opens. The
  composer's emoji picker opens above the composer like the GIF picker. A new
  `around` option lets both sit above the whole composer box while still
  lined up with their button. Escape still gives focus back to the button.
- **Channel layout settings.** The category of a channel is a dropdown whose
  text no longer runs under its arrow. A category's buttons no longer take
  the mono type of its title, so its Rename and Delete line up with the
  channels' below.
- **Members and roles.** The role tag used the class `member`, which also
  styles the member list's full-width buttons. The tags are now
  `role-member`, `role-owner` and `role-moderator`. Time out, Remove and Ban
  are red icon buttons with a tooltip, like Message and Add friend in the
  same row, so a row's actions fit on one line. Their accessible names have
  not changed. Every row is its own grid, so the actions column has a fixed
  width (`auto` would differ from row to row). The list's general rule for
  the last span of a row (wrap, 12 px apart) does not apply here.
- **Appearance.** The theme and colour cards have room for three and four in
  a row. "Follow the system" stays on one line, and the colour cards show
  their swatch beside the name. Each heading has space above its cards.
- **Smaller fixes.**
  - The whole row of a voice channel lights up on hover, its chat button
    included, like a text channel.
  - A friend's avatar in Catch up's activity is centred on its two lines.
  - The voice message speed chip is 24 px tall (WCAG 2.5.8).
  - In the quick switcher, a person's avatar sits in the same 28 px slot as
    a channel's mark.
  - "Join room" in the lobby has the size and type of "Open chat" beside it.
  - Remove, Block, Decline, Cancel and Unblock on the friends page are
    secondary buttons, no longer links next to a filled one.
- **No text under 11 px** where it is read: timestamps, the GIF marks, key
  caps, "This device", security states, the saved mark, live and pairing
  tags. Counts in 16 px circles, small avatars' initials and the spoiler
  cover stay at 9 to 10 px; they have to fit in their shape.

## Consequences

- Two things the script still reports are by design: the bell that shows
  over a voice channel's "0/8" on hover, and the speed chip being smaller
  than the round play button.
- Markdown links (`[text](url)`) are still shown as typed, with the address
  linked. Whether to draw them as links is a product question, left open.
