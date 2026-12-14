# ADR 0094: Ninth polish round: finding your way

- Status: accepted
- Date: 2026-12-14

## Context

This round looked at the places off the main conversation: the lobby,
events, a voice room, Create or join, the quick switcher, both settings
windows and Catch up, in both themes. Four things stood out:

1. the quick switcher (ADR 0051) listed twelve rows of "# general", told
   apart only by a faint community name, and the community open now was not
   first;
2. an empty voice room showed one speaker icon in a circle: nothing of the
   room, its seats or its community;
3. the settings lists (ten to twelve sections) were plain text rows, the
   current one only a little darker;
4. an empty channel said "No messages yet. Say hello!" right under its start
   ("This is the start of #general"), saying the same thing twice.

Burak chose all four.

## Decision

1. **Quick switcher.** A channel row shows its community's mark (ADR 0055,
   0072) before the community's name; a community row shows its mark
   instead of the old initials badge. `/api/places` now gives each
   community's chosen colour. Among matches, the community open now (from
   the address) gains 45 points: more than a recent visit (at most 40), less
   than the gap between match kinds (a name that starts with the letters
   beats one that only has them inside).
2. **Empty voice room.** The room's seats, up to eight, as dashed rings with
   a faint tint, in the community's two colours by turns (the first darkened
   on the light theme, ADR 0093), and "8 empty seats" in small mono capitals
   above the existing line. The seats are decorative; the words say it.
3. **Settings lists.** Each section has a small line icon (two new ones,
   `keyboard` and `crown`), and the current one a 3 px accent bar on its
   left edge with its icon in the accent; on a narrow window, where the
   sections run across, the bar is under it. The list is 240 px wide (was
   220) so "Username and privacy" stays on one line; a longer name (German)
   wraps with its icon by the first line.
4. **Empty channel.** The start stands alone; "No messages yet" stays only
   where a place has no start of its own.

## Consequences

- The places response carries `color` per community (null when the id
  picks it).
- Tests: `switcher/switcher.test.ts` (the community open now comes first);
  the server's places test; e2e `31-empty-places` checks the start stands
  alone.
