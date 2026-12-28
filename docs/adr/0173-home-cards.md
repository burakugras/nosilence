# 0173: Home as cards, with a side

Date: 2026-12-28

Builds on ADR 0168 (people first) and ADR 0172 (a friend beside the friends).

## Context

Friends became cards with a side that reaches the page's edge (ADR 0172). Home
beside it looked like another app: two wide room cards, mostly empty with one
person in them; long rows with the words at one end and the time at the other;
and all of it in the middle of a wide window.

## Decision

- **One grid of cards**, from the left as on Friends: the voice rooms, then a
  card for each place with something new. A wide window gets more cards in a
  row, not wider ones.
- **A room's card** has its people on the coloured ground, then its name, the
  community, Join and how many are talking. Four pictures, then a number.
- **A place's card** has whose it is, how many are new, two lines of the newest
  message, the time and Mark read, always in sight. A click anywhere on it
  opens the place, so the Open and Reply buttons are gone.
- The two lines keep their height while the message opens and when it is short:
  nothing moves (ADR 0078).
- **Six places, then "Show all"**. The first six are the mentions, direct
  messages and busiest channels. With all shown, the newest message is opened
  for 24 of them; the rest show their count.
- **The side** has the next events and the friends around. Choosing a friend
  shows them in full on Friends (`/friends?with=<id>`). When everyone who is
  around is in a voice room, it says so.
- Under 860 pixels of page the side goes below, in one column.

## Options considered

Burak saw them as a page to click through.

- **Rooms as cards, messages as rows**: shorter with many places, but the rows
  stay long and only half the page matches Friends.
- **The chosen place in the side**, with its last messages and a reply box: a
  reply without leaving Home, but no room for the events, one more click to
  the conversation, and the most to build. It can still come later.

## Consequences

- Cards take more height than rows; the limit of six keeps the page short.
- "Mark all read" marks the places that are folded too, as the count beside the
  heading says how many there are.
- The scenario "home cards" checks the grid, the side, the folding and narrow
  windows.
