# ADR 0047: Home: active friends, upcoming events, friend tabs

- Status: superseded by ADR 0056 (2026-12-10: Home is Catch up; friends in voice and events soon are cards in its feed, all events under Events in the header)
- Date: 2026-12-04

## Context

Home showed only the friends list and the direct messages. It said nothing
about what was going on: which friends are in a voice channel right now, or
what is planned in the user's communities. The friends list mixed requests,
friends and blocked people in one long page.

## Decision

Burak's choices: 1A, 2A, 3A, 4A, 5A.

1. **The server tells friends where a friend is in voice (1A),** on the
   user's own topic: `friends_activity` (everything, on join and when friends
   or communities change) and `friend_activity` (one friend's change). It is
   read from the presence of the communities the user shares with the friend,
   which the user topic already follows, so it tells nothing the user could
   not see on those communities' pages. A friend in voice in a community the
   user is not in stays only "online". Only changes about a friend, or in a
   community where a friend is in voice, are looked at; channel names are
   looked up once and kept.
2. **"Active now" (2A):** one card per voice channel with friends in it: the
   channel and its community, the friends there by name, "LIVE" when one
   shares their screen, the faces of everyone in it (five, then "+N") and
   Join. Join starts the call from Home, which belongs to the app (ADR 0016),
   so the user stays on Home and the voice panel takes over. The busiest
   channel comes first. With nobody in voice, a quiet line says what will
   show.
3. **"Upcoming events" (3A):** `GET /api/events/upcoming` returns, across the
   user's communities, the events on now and those starting within seven
   days, and later ones the user is interested in; live first, then soonest,
   at most five, with the community's and channel's names. A card opens its
   community. The list is loaded again every minute, on `event_started` and
   after a reconnect.
4. **Friend tabs (4A):** Online, All, Pending (incoming and outgoing
   requests; the incoming count as a red badge) and Blocked, each with an
   empty line of its own. The page opens on Pending when a request waits,
   otherwise on Online. Adding a friend stays above the tabs. The Friends row
   in the sidebar already counted requests (ADR 0016).
5. **Layout (5A):** the friends in the middle; on the right a 300 px column
   with the two cards, which stays in view while the list scrolls. Below
   1100 px the column goes above the friends, the two cards side by side.

## Consequences

- No new table or migration; one new endpoint and two user-topic events.
- A friend who is invisible but in voice is shown in that channel, as the
  community page already shows them there.
- The work on a presence change grows with the user's communities and
  friends; it is skipped when the change concerns neither.
