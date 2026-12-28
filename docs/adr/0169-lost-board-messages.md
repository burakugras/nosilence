# ADR 0169: A whiteboard that survives lost messages

- Status: accepted
- Date: 2026-12-28
- Builds on: ADR 0007 (call encryption), ADR 0127 (watching together), ADR 0133
  (the whiteboard)

## Context

Once, in a full E2E run, B opened the whiteboard and A never saw it. With A's
processor slowed 10 and 16 times, the same happened again and again, and a trace
of each step showed why:

- Whenever someone joins or leaves, the call gets a new key. Each device takes
  it over when it gets to it, so for a moment one can send with a key that
  another does not have yet.
- Sound and pictures go on and are heard again with the next frames. A data
  message comes once: LiveKit cannot open it and drops it without a word. It
  also comes without a sender when the list of people is behind.
- The board's opening was sent once. A device that missed it refused every line
  after it too, as belonging to a board it did not know.

So a slow computer could miss the board for the whole call, or a line, an erase
or the end of it.

## Decision

- Who has the board says so every 4 seconds (`here`): its id and a digest of its
  finished lines. One is enough: a device that just heard the same stays quiet.
- Who does not have that board, or has other lines, asks (`ask`), and only they
  get the finished lines. A line for an unknown board asks at once.
- A whole line takes the place of one that missed a piece.
- What was erased stays erased and an ended board stays ended; who still has
  either is told again. Who may end a board is checked as before (ADR 0135).
- Limits: one question a second, one answer a second to a person, and three
  questions about the same difference.

## Options considered

- **Send the opening again a few times**: smaller, but mends only the opening,
  and only if the device catches up in time.
- **Keep messages that cannot be opened and try again with the next key**: mends
  every kind of message, but inside LiveKit, which we would have to patch and
  carry along.

## Consequences

- With a board open, one small message goes out about every 4 seconds.
- Watching together already repeats itself every 5 seconds and needed nothing.
- Sound effects, and the notice that someone saved a clip, still go out once.
  A device behind by that moment misses them. (The clip notice no longer: ADR 0170.)
- The scenario "lost board" makes a device lose the opening, a line and the end;
  without this change it fails.
- Found on the way: opened directly, the friends page showed everyone as offline
  for a moment and then moved them to their cards, closing a menu just opened.
  It now waits until it knows who is online, 1.5 seconds at most.
