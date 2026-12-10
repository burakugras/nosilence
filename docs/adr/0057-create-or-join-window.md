# ADR 0057: "Create or join" opens a window like the quick switcher's

- Status: accepted
- Date: 2026-12-10

## Context

"Create or join" at the bottom of the sidebar's communities opened a page
(`/new`) with two forms: an invite link field with "Open invite", and a
community name with "Create community". Burak asked for it to open a window
like the one Ctrl+K opens (ADR 0051) instead.

## Decision

- **A window, not a page.** "Create or join" is a button that opens a
  dialog in the quick switcher's place and look: centred near the top over a
  blurred page, one large field, a row below saying what Enter will do, and
  the keys at the bottom. Escape or a click outside closes it; focus goes
  back to the button.
- **One field for both.** What is typed decides:
  - a name: the row reads `Create “<name>”` with the mark the community
    would get, "A new community, with you as its owner"; Enter creates it
    and opens its lobby;
  - an invite link (web or `nosilence://`), or a bare invite code as long
    as ours (43 letters; a shorter single word stays a name): the row reads
    "Open this invite"; Enter opens the invite page, where Join is.
  - nothing yet: two short lines explain Create and Join.
- Name rules are the same as before (50 letters at most); an error shows
  under the row.
- The `/new` page and `NewCommunityPage` are gone.

## Consequences

- Creating takes one field and Enter; joining is a paste and Enter.
- A one-word name of 40 or more letters and digits would be read as an
  invite code: unlikely, and the row says what Enter will do before it is
  pressed.
