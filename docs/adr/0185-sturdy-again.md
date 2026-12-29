# 0185: Nonsense, silence and one bad device

Date: 2026-12-29

Builds on [ADR 0183](0183-sturdy.md) (a failure stays where it happens) and
[ADR 0007](0007-voice-e2ee.md) (the call's keys).

## Context

The second look for weak places put pressure on the app instead of reading it:
every API route and live event with nonsense in every field, the calls' data
messages too, and the client with a server that answers with errors, with
another network's page, or not at all.

What broke:

- **One device could end everyone's call.** The server cannot read a key
  package. A broken one was refused by each member in silence, so the server
  took them all for dead and had everybody start over. After the fourth time in 30
  seconds their calls ended. Any member could do it on purpose.
- **The client took silence for an answer.** With the server away for a moment
  a person was shown the sign-in page, an open community became "it does not
  exist, or you are not a member any more", an invite was called invalid, and
  the page that deletes an account said there was no one to hand a community
  to. Friends said "Loading…" for ever.
- A request had no time limit, and a page of HTML with status 200 counted as an
  empty answer.
- Four routes crashed on a missing or misshapen field. The live events and the
  calls' messages held.

## Decision

- **A member says that it refuses** (`refuse`). Another is asked; when none
  adds the newcomer, only that one starts over. Refused three times in a minute,
  a person waits. When nobody answers at all, everyone starts over as before.
- **Only a no is a no.** "Not found", "invalid" and "signed out" are said when
  the server said so (4xx). Otherwise `LoadFailed` stands there: it says that it
  could not be loaded, tries again by itself and has a button. What is on screen
  stays. The live connection reads its refusals the same way.
- **Reading asks again** after 0.4 and 1.5 seconds, so a server that starts anew
  is mostly not noticed. A change is never sent twice: it may have happened.
- A request ends after 30 seconds. A successful answer that is no JSON is no
  connection.
- The four routes refuse. The probe of every route
  ([ADR 0148](0148-authorization-probe.md)) now also sends nonsense, so a route
  added later is tried without anyone writing a test.

## Consequences

- An older app does not say that it refuses: with one alone in a call the old
  behaviour stays until it is updated.
- A member who is in the call can still send the others a broken change of
  keys. The server cannot tell; a moderator can remove them.
- Storage and LiveKit being away were not part of this round.
- The scenario `110-server-away` covers the client.
