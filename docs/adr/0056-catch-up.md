# ADR 0056: Catch up

- Status: accepted
- Date: 2026-12-10

## Context

Home was the friends page with two cards on the side, "Active now" and
"Upcoming events" (ADR 0047). After the new look (ADR 0055) Burak found it
bare and careless, the two cards unrelated to the page, and asked for a page
the user can make their own. Of three directions (widgets, a personal room,
calm and focused) in two examples each, he chose "Catch up".

## Decision

Burak's choices (all as recommended): the friends page gets its own place;
upcoming events go into the feed (when soon) and the header; the newest
message of the first six places is shown; the fixes before it were merged on
their own.

- **Home is Catch up** (`/`). A welcome over the pattern band says how much
  is new and where, and how long the user was away (kept on the device when
  the app goes to the background). Filters: All, Mentions, Messages, Voice,
  Events.
- **A card per place**, in this order: channels that mention the user,
  direct and group messages, voice channels friends are talking in, events
  live or starting within three hours, then channels with new messages (most
  first). A card links to its place, says how many are new, and has Open (or
  Reply) and Mark read; a voice card has Join, which starts the call without
  leaving Home. The newest message of the first six places with messages is
  fetched and opened on the device (still end-to-end: the server sends it
  sealed); a newer message refreshes it. Mark read marks the place read up
  to its newest message; Mark all read does it for every place.
- **On the side**: Activity, what each friend around is doing: talking (or
  sharing their screen) in a voice channel, linked there; else a status text
  they set; else their status. Those in voice come first. (It replaced
  "Online now" and a list of quick links, all of which are in the header and
  the sidebar.) The welcome band runs the full width above the feed and the
  side, and the page has no width limit: on a wide window the band shows
  more circles of the same size (as in the concept), not bigger ones.
- **Events**: "All" shows the events on now or starting within three hours;
  the Events filter shows every upcoming one (this week's, and later ones
  the user is interested in; up to ten), with its day when not today.
- **Friends** moved to `/friends`, with "Friends" (and its request count) in
  Home's column under "Catch up". Every upcoming event is under "Events" in
  the header. The "Active now" card is gone: friends in voice are cards in
  the feed.
- Counts come from `/api/places` and the conversations list. Creating,
  changing or cancelling an event now also tells every member on their own
  topic (`events_changed`), so an open Home (and the Events list) shows it at
  once: before, only pages of that community heard it.

## Consequences

- Opening the app no longer shows the friends page first.
- Up to six message pages are fetched when Home opens.
