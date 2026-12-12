# ADR 0072: A community's colour

- Status: accepted
- Date: 2026-12-12

## Context

Every community had two colours, picked from eight pairs by a hash of its id
(ADR 0055). They showed only in its mark and, since ADR 0071, on its voice
room tables. The owner could not choose them, and the rest of the community
(its lobby, its channel column) wore the user's theme colours only.

Burak chose that the owner picks the colour and that it shows across the
community, over spreading the id's colour without a choice, or adding a
pattern choice on top.

## Decision

- **A name from a fixed palette.** The server stores `communities.color`, one
  of `blossom lilac mint sun sky rose sage peach`, or null. It validates the
  name only; the client holds the two shades of each (`COMMUNITY_COLORS`).
  These are the eight pairs from ADR 0055, so a community with no choice keeps
  the colour it had.
- **The owner picks it.** It sits in Overview, next to the name and sound
  effects, behind the same rule (`:rename_community`). Moderators help run a
  community but do not change what it is (ADR 0012); the colour is part of
  that, like the name.
- **Shown everywhere the community is itself:**
  - its mark on the rail, in the lobby and in the settings' picker;
  - a stripe in its two colours under its name in the channel column;
  - the lobby band: the coloured circles in its two shades and pastel ones
    (each mixed with white, so they read in both themes), the breathing
    circle in the second shade; the dotted top rows keep the theme's colours;
  - the voice room's table (ADR 0071).
- **Not on buttons, links or the selected channel.** Those keep the user's
  own accent (ADR 0059): it is chosen for contrast in each theme, and the
  community's shades are pastels that would fail it as text or as a button
  behind white text.
- **Live for every member.** A change is broadcast on the community's topic
  (open pages reload its details) and on each member's own topic as
  `community_restyled` (the rail repaints). Like a rename, it counts as a
  change, so a list fetched before it is fetched again.

## Consequences

- A new colour needs both a server name and a client pair; an unknown name
  (an older app) falls back to the id's colour.
- The picker can not take a colour back to "picked by its id"; the API
  accepts null for that, the settings do not offer it, since the id's colour
  is always one of the eight.
- e2e `51-community-color`: the owner sees eight, picks one; a member's rail
  mark and channel column change without reloading; the lobby band takes it;
  a member sees no picker.
