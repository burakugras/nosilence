# ADR 0155: The call's screens keep their room

- Status: accepted
- Date: 2026-12-27
- Builds on: [ADR 0154](0154-narrow-window-fixes.md); ADR 0044 (camera and
  screen in the voice panel), ADR 0071 (the voice room's page), ADR 0103 (a
  stage above the chat), ADR 0133 (the whiteboard)

## Context

A polish round through the call's screens (room, camera, stream, whiteboard)
at 1280x800, 860x640, 720x640 and 420x520 found:

- The voice panel's row of buttons ran past the sidebar: by 9 px always, by
  29 px while live, which hid half of the sound effects button in a window of
  any width.
- With a stream, a video or the whiteboard open on the room's own page, the
  people's large cards filled what was left: the room's chat and its message
  box were pushed off the page, at 1280x800 too.
- In a narrow window "2 people here" and "You are here" broke into two or
  three lines, and a channel's name was cut through a letter.
- The time on a message that mentions the reader was too faint on its tint in
  the dark themes (4.26:1; WCAG AA asks 4.5:1), and the author's name beside
  a mention was 22 px high to press (24 px asked).
- Running the end-to-end scenarios side by side brought out a server error:
  two saves of a community's channel order at the same moment locked the rows
  in different orders, and the database ended one of them (deadlock, 500).

For the cards the options were one row of small cards, folding the room by
itself, or keeping the cards and shrinking the stage. Burak chose the small
row: who speaks and the chat both stay in view.

## Decision

- **Voice panel:** the row's columns fit the panel. "Screen" gives way to the
  LIVE mark while live; in the narrower sidebar (windows up to 1000 px) the
  camera and screen are icons. The names stay as tooltips and labels.
- **Something on the stage:** the room's people are one row of small cards
  (picture or camera, LIVE, name, watchers, Watch), framed in green when they
  speak; they grow back when the stage closes. The stage gives way before the
  message box leaves the page. In a window up to 600 px high the cards wait
  and the room keeps its header line.
- **Narrow window:** the room's header is one line, without "You are here"
  (the call's controls beside it say so); a long channel name ends in "...".
- **Mentions:** the time on a tinted row uses the stronger muted colour; an
  author's name is at least 24 px to press, the line as high as before.
- **Channel order:** a save locks the community's row first (`FOR NO KEY
  UPDATE`: messages and joins go on), so saves wait for each other. The
  settings page sends its changes one after the other, so the last one made
  holds and a new channel does not overtake an order saved without it.

## Testing

- The new end-to-end `call stage` scenario measures the call's screens;
  `accessibility` now checks a mention in every look; `categories` saves 30
  orders at once (28 failed without the lock).
- `E2E_SHARD=1/3 node run.mjs` runs a third of the scenarios with accounts and
  results of its own, so three can run side by side (about 7 minutes instead
  of 18). Four scenarios that leaned on what earlier ones left, or on speed,
  now make or wait for what they need.
