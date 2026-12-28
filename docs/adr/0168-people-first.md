# ADR 0168: Home and Friends, people first

- Status: accepted; Friends changed by ADR 0172
- Date: 2026-12-28
- Builds on: ADR 0047 (friends' activity), ADR 0056 (Catch up), ADR 0101 (first
  steps)
- Replaces: the filters of Home (ADR 0056), the pattern bands of Home and
  Friends (ADR 0068, 0093), the tabs of Friends

## Context

Burak was not happy with how Home and Friends felt. Both began with a wide band
of pattern that said nothing, and the people, the reason to open the app, came
last: in a thin column on Home, in rows behind tabs on Friends.

## Decision

Burak saw three directions as pictures and as a prototype that can be clicked,
and chose "people first" for both pages.

Home, from the top:

- **Voice rooms** as large cards: the faces of the friends in them, who shares
  a screen, and Join. With fewer than two such rooms, quiet ones (one a
  community) fill up to two, so there is always a room to start in.
- **Waiting for you**: a row for each place with something new, its newest
  message opened on the device. Mentions first, then direct messages, then the
  busiest channels. A mention's badge counts the mentions; its words for screen
  readers count all the new messages.
- With nothing new, **Where you left off**: up to three places the user was in
  last. A new account sees its first steps there.
- Beside them, the **next events** with a star for interest, and the **friends
  around now** who are not in a room already shown above.

Friends:

- One page without tabs: requests to the user, friends around now, friends
  offline, the user's own requests, and blocked people folded away.
- Those around are **cards with their own picture or pattern**, what they are
  doing, and one main button: Join when they are in a room, else Message.
- A search over the user's friends. It runs on the device.
- Adding a friend opens with a button; with no friends yet it is open already.

A room is never called empty. The server tells a user only about rooms their
friends are in (ADR 0047), so the card says "no friends here yet".

## Options considered

- **A calm list** (A): the least to look at and the fastest to scan, but it
  keeps people as rows and is closest to what did not feel right.
- **A board** (C): tiles for everything at once. Rich with much going on, but
  uneven and half empty on a quiet day.

## Consequences

- No server change: Home and Friends use the data they already had.
- Home's filters and the friends tabs are gone. Home shows events, mentions and
  messages in places of their own, which is what the filters were for.
- Home does not know who is speaking at the moment, so a face has no ring there.
- `patternColours` (ADR 0093) had no user left and is removed.
- The scenario "people first" checks both pages; "narrow window" checks that
  nothing runs past the page down to 420 px.
