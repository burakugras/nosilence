# ADR 0088: Fifth polish round: voice room and events

- Status: accepted
- Date: 2026-12-14

## Context

The fourth round (ADR 0087) left the voice room and the events screens out.
A tour of them (24 shots: an empty and a full room, an event planned, with
interest, live) found:

1. in a call, the side list's last rows were cut by the voice panel under it,
   with nothing saying the list went on;
2. in the lobby, slices of the band's circles showed either side of the room
   card that overlapped it;
3. the lobby's event rows came a moment after the rest, and a live event in a
   voice channel had no Join there (it had one in the side list);
4. the event form's start time was cut ("03:00 A");
5. an event's moderator actions were bare text links, "Start now" as quiet as
   "Delete";
6. the user's own interest was shown by their name; and two strings were not
   translated: "N interested: …" on the card and "members" in the lobby.

Burak chose to fix all of them in one round.

## Decision

1. `useScrollEdges` marks a scrolling box with `data-more` (above, below,
   both), and the CSS fades that edge, as the community list does
   (ADR 0074). Both side lists use it. It is set on the element itself, so
   scrolling renders nothing.
2. The room card sits under the band (200 px) instead of over its edge.
3. A community's events are kept in memory (ADR 0080): on a return the last
   list shows at once and the fresh one replaces it. Another community never
   shows it. A live event in a voice channel has Join on its lobby row, or
   "In call" when the user is there.
4. The start and end time fields are as wide as each other, with less inner
   padding.
5. The actions are buttons: Start now (or End) filled with an icon, Edit
   quieter, Delete in red at the end of the row.
6. The user is "you", first, in the interested list; the count and the
   members are plural words in the four languages
   (`communities.interestedWho`, `communities.memberCount`).

## Consequences

- Tests: `ui/scrollEdges.test.tsx`; the kept events list and "you" in
  `events.test.tsx`; the lobby's Join and the member count in
  `CommunityView.test.tsx`.
