# 0184: Wide windows

Date: 2026-12-29

## Context

In a window of 1920 px the cards of Home, Friends and the lobby gathered on
the left, block under block, with empty space beside them. A long message ran
over the whole width, some two hundred letters a line. In a narrow window the
card with a long community name touched the right edge.

Three layouts were tried in the app itself: everything in the middle with a
widest width, cards that stretch over the row, and blocks side by side.

## Decision

- **Side by side** (Burak's choice), by the width of the main column, not of
  the window:
  - Home from 1330 px: voice rooms on the left, what waits (or where one left
    off) on the right. Below that a half would hold one large card.
  - Friends from 1200 px: who is around, and beside them who is offline. A third
    block goes under them.
  - The lobby from 1200 px: rooms one under the other on the left; channels and
    events on the right.
- One block alone keeps the whole width. While Home loads, the shapes have the
  places of what comes, so nothing moves.
- It is style only: the order in the page, and so for the keyboard and screen
  readers, stays rooms first.
- **A message's text is at most 50 times the text size wide**, 750 px at the
  usual size, about a hundred letters. Pictures, files and polls are not
  touched.
- The card with the community's name keeps the page's margin on both sides.

## Consequences

- With everybody online, Friends still has space on the right.
- Two blocks of different height leave space under the shorter one.
- The scenario `109-wide-screens` checks both widths, the line and the card.
