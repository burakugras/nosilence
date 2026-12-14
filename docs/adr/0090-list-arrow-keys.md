# ADR 0090: Arrow keys in the channel and member lists

- Status: accepted
- Date: 2026-12-14

## Context

ADR 0086 gave the message list one Tab stop and arrow keys, and left the
side lists to Tab. In a community with many channels, getting past the
channel list took a Tab per channel and per bell, and the same in the
members column. Options:

- **One stop and arrows**: each list is one Tab stop; ↑/↓ and Home/End
  move between rows, ←/→ between a row's controls;
- **Arrows only**: Tab unchanged, arrows as a shortcut on top; small, but
  the number of Tab stops stays;
- **One stop, arrows and type-ahead**: also jump by a first letter and
  arrows in the communities column; the most work, and letters already
  start a message (ADR 0086).

Burak chose the first.

## Decision

- `ui/listKeys.ts` (`useListKeys`) works on the page's elements, as the
  message keys do, so moving draws nothing again. The list's controls
  (links and enabled buttons) are its cells. Controls inside an element
  marked `data-keys-row` form one row; any other control is a row by
  itself. Open cards and menus (`role="dialog"`, `role="menu"`) inside a
  list keep their own keys and stops.
- **One stop:** the control last in use, else the open page's
  (`aria-current`), else a selected tab, else the first, has
  `tabindex="0"`; the others `-1`. The attribute is set, not only the
  property, because a link reads 0 without one and F6 looks for the stop by
  it. Focusing a control any other way (a click, F6) makes it the stop. A
  watcher keeps one stop as rows come and go (unread counts, people joining
  a call, a button becoming disabled while joining).
- **Keys:** ↑/↓ go to the start of the row before or after; Home/End to the
  first or last row; ←/→ go round a row's controls. Keys with Ctrl, Alt,
  Shift or Meta are left to the app (Alt+↑/↓ still change channel).
- Used by the community's channel list (a text channel and its bell, a
  voice channel with its bell and chat, each person in a call with their
  Live and Disconnect buttons), the home list, and the members column
  (its two tabs are one row).
- F6 lands on a list's stop (`shortcuts/regions.ts`).
- The shortcut sheet lists the keys under "In the channel and member
  lists", in the four languages.
- A category's title now shows its focus ring inside the row like the
  channels', instead of a pill cut by the list's edge.

## Consequences

- Past a list of any length in one Tab; screen reader users move with the
  arrows they expect in a list.
- New rows with more than one control need `data-keys-row`.
- The communities column keeps Tab; type-ahead is not done.
- Tests: `ui/listKeys.test.tsx` (one stop, rows, row controls, kept stop,
  rows coming and going, F6, modifiers) and e2e scenario `62-keyboard`
  (side list and members).
