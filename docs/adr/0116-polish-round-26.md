# ADR 0116: Twenty-sixth polish round: search

- Status: accepted
- Date: 2026-12-23

## Context

This round looked at search (ADR 0025) in a community and in conversations,
with several results, none, a long message and opening one, plus the saved
messages panel, in both themes. The results are right and the found words
marked. Three things around them were weak:

1. **The panel was empty while searching.** Only the heading said
   "Searching…". The first search of a conversation took 3.7 s (the keys are
   readied the first time), with nothing below it.
2. **The filters were told only when nothing was found.** `from:@username`
   and `in:#channel` appeared in the "No messages found" text and in the
   field's tooltip, nowhere a newcomer would look first.
3. **An opened result was soon lost.** The message lit up for 1.6 s, often
   over before the eye came back from the panel, and the panel did not show
   which result was open.

## Decision

- While a search runs, the panel shows four result-shaped skeleton cards
  (ADR 0070). They are hidden from screen readers; the heading already says
  "Searching…".
- An empty, focused search field offers its filters under it: `from:@`
  ("a person") and, in a community, `in:#` ("a channel"). A click or Enter
  writes one into the field and keeps it focused; ↓ from the field reaches
  them, ↑ and Escape go back. The list is the field's description, so a
  screen reader hears it too. It closes as soon as the field has text.
- The result last opened is marked in the panel (`aria-current`, an accent
  edge and the selected background) until the next search.
- A message pointed at (a search result, a quote, a pin) stays lit for 2.6 s,
  holding its colour for the first 60%, slightly stronger. With less motion it
  is lit without the fade.

## Consequences

- The longer light applies to every jump to a message, not only from search:
  one behaviour everywhere.
- Tests: `search.test.tsx` (skeleton, the opened mark, the filter hints by
  mouse and keyboard, no `in:` in conversations) and the `04-search` E2E
  scenario (a hint writes itself in, the opened result stays marked).
