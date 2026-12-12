# ADR 0067: A narrow channel, and focus rings inside frames

- Status: accepted
- Date: 2026-12-12

## Context

A second design tour of every screen (both themes, 1280 and 1920 wide) found three
faults:

- With a thread open at 1280 wide, the channel beside it is about 380 px. Its
  header's 200 px search box pushed the inbox and saved buttons over the thread's
  title, and both composers left the text a few letters wide.
- The quick switcher's and "Create or join"'s field drew the general 3 px focus
  ring around text that has no padding, so the ring touched the letters.
- The composer's text area drew the same ring inside the composer's own frame,
  which already shows focus: a frame inside a frame.

## Decision

- **A channel narrower than 560 px** (a container query on `.text-channel`, so a
  thread panel counts on its own): the header's gaps are smaller, the search box
  folds to its icon and opens to 160 px on focus or while it holds a query, and
  the composer puts the text on its own row with the tools and Send under it.
- **No inner focus ring** in the switcher field and the composer's text area; the
  panel and the composer's frame show focus.

## Consequences

- CSS only. The thread panel and any narrow window get the same layout.
- Other behaviour seen on the tour stays as decided: others' messages never
  scroll a reader at the bottom (they are announced instead), and a new
  thread's "New" tint fades after its three seconds.
