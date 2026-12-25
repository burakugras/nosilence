# ADR 0144: A polish round: the lobby card, dialog feet, sign-in, the day's first tools

- Status: accepted
- Date: 2026-12-25
- Builds on: [ADR 0143](0143-polish-gathering.md) (narrow pages centred),
  [ADR 0088](0088-polish-round-5.md) (fading scroll edges)

## Context

A polish round through the lobby, events, polls, the message tools, the
emoji and GIF pickers, threads, search, the shortcuts and settings dialogs
and the sign-in pages found:

- A regression from ADR 0143: centring narrow pages was written for every
  `section` straight in `.main-scroll`, and the lobby's room card and room
  list are such sections. The rule overrode the card's own margins, so it
  ran from edge to edge of the main panel.
- The shortcuts dialog and the settings pages that scroll cut their last row
  in half at the foot ("Back to the message box", "Preview camera"), with
  nothing to say more was below.
- On the sign-in and register cards the links stood 50px under the button:
  the form's gap, the room kept for its message, and the paragraph's margin.
  The card was also deeper under its links than over its heading.
- The tools of the day's first message sat a few pixels under the day's
  line, crowding it.

## Decision

- `Page` marks its section `page`, and only `.main-scroll > section.page` is
  centred. The lobby's sections keep their margins.
- The settings page (user and community settings) and the shortcuts
  dialog's list use `useScrollEdges`, and a `fade-foot` class fades their
  foot while more is below. The top stays sharp, as the close button is
  there.
- The links after an auth form have no top margin and the card's last line
  no bottom margin; the room kept for the form's message stays, so an error
  does not move the card.
- After a day line, a message's tools sit at `-8px` rather than `-18px`.

## Consequences

- A page section that is not a `Page` keeps whatever margins it sets.
- The e2e scenario `polish edges` checks the lobby card's margins, the
  shortcuts and settings feet (and no fade at the end), the auth cards'
  spacing and the day's first tools, in both themes where it matters.
