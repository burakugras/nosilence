# ADR 0151: The call panel's bubble closes on any other click; the away note on top

- Status: accepted
- Date: 2026-12-26
- Builds on: [ADR 0016](0016-layout.md) (the call panel and its bubble),
  [ADR 0134](0134-away-in-calls.md) (muted while away)

## Context

Burak found two things in the call panel:

- In the room, a click on "Voice connected" pins the connection bubble. It
  closed only after its four seconds, so pressing another button (Together,
  Camera) left it over the panel.
- The note "Your microphone went off after N minutes away" sat under
  "Voice connected", between it and the buttons, where it read as part of
  the connection line.

## Decision

- **A pinned bubble closes at once** on a press anywhere outside "Voice
  connected" (a `pointerdown` listener, in the capture phase so a button
  that stops the event still closes it) or on Escape. The four seconds stay
  for when nothing else happens.
- **The away note is the panel's first row**, full width, above "Voice
  connected".

## Consequences

- A client test covers both; the end-to-end `away` scenario checks the note
  is above "Voice connected" and that pressing Together closes a pinned
  bubble.
