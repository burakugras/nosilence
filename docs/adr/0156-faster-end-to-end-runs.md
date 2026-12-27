# ADR 0156: Faster end-to-end runs

- Status: accepted
- Date: 2026-12-27
- Builds on: [ADR 0147](0147-test-stability.md), [ADR 0155](0155-call-screens-keep-their-room.md)
  (shards, which this replaces); ADR 0028 (the end-to-end scenarios)

## Context

The 94 scenarios took about 18 minutes one after the other, and about 7 in
three hand-started shards. Measuring where the time went found:

- **The development server, most of all.** Phoenix looked for changed code and
  waiting migrations before every request, one request at a time: 50 ms for
  the simplest answer, 134 ms with ten at once, 75 requests a second at most.
  Everyone's development work paid for it, not only the tests.
- Each page came as about 400 separate modules from Vite.
- The runner waited up to 2 s after each scenario for a "Leave call" button
  that was not there; "old messages" waited 45 s for the message limit.
- Fixed shards ended at different times.

## Decision

- **Server, development only:** `NosilenceWeb.Plugs.DevChecks` runs those
  checks at most once a second (2,300 requests a second instead of 75). Changed
  code still loads by itself. A failed check is not remembered: a compile error
  shows on every request until it is fixed. Production never had the checks.
- **One command, several workers:** `run.mjs` starts three workers
  (`--workers N`), each with its own browser and its own two accounts. They
  take scenarios from one list, the longest of the last run first. This
  replaces `E2E_SHARD`. Three leaves room for a computer in use.
- **A bundled client:** the run builds the client itself (about a second, a
  development build, so React's checks and the test hooks stay) and serves it;
  Chrome opens it for the app's usual address. Vite's development server is no
  longer needed for a run, and the scenarios now run under the web build's
  Content Security Policy.
- **Between scenarios** a worker puts back the window's size, the network,
  intercepted requests, media settings and A and B's friendship, so a failed
  scenario does not take others with it.
- **Email limit in development:** 200 an hour, not 20: a run makes about seven
  accounts, all from 127.0.0.1. Production's limit is unchanged.

Not done: more workers by default (memory), trying a failed scenario again (it
would hide exactly the faults below).

## What the speed brought out

Faults in the app, fixed here:

- **Channel order:** the answer to an earlier move could show the old order for
  a moment, and a press then was lost. The order just chosen now stays until
  the answer to its own save (reloads are numbered).
- **After a lost connection** a community's unread counts, channels and order
  stayed as they were; so did a message that came while the page was loading.
  The community loads again each time its connection opens.
- **A link card** grew when its picture opened and pushed the last message out
  of sight, where it stayed unread. The picture's place is kept from the start.
- **Watching together:** with the video paused, a viewer could stay up to a
  second from the host's picture. Paused, the tolerance is now 0.1 s.
- **Rows with an unread count** had a label that disagreed with what is seen
  (WCAG 2.5.3). Their names are hidden text now, as in the communities' rail.

Scenarios that leaned on what came before now make what they need; the one
with a moved clock has a page of its own.

## Testing

- Two full runs in a row: 94 of 94, in 214 s and 190 s, on a computer in
  use.
- Unit tests for the development checks, the channel order, the reload after
  a connection opens, and the link card.
