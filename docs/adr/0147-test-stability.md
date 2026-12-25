# ADR 0147: Tests that pass in any order, on a busy machine

- Status: accepted
- Date: 2026-12-26
- Builds on: [ADR 0011](0011-network-measurement-and-webhooks.md) (daily metrics),
  [ADR 0110](0110-conversation-calls.md) (calls), [ADR 0133](0133-call-whiteboard.md)
  (whiteboard)

## Context

The server tests were run five times with random seeds and the client tests
five times in a shuffled order, the end-to-end suite three times, to find
tests that fail now and then. They failed in 4 of 5 server runs and 3 of 5
client runs. None of the failures was a bug a user would meet; each was a
test leaning on something it did not set up:

- **A shared row.** Every message sent adds one to the day's metrics row
  (ADR 0011). In the test sandbox each test holds its writes in a
  transaction until it ends, so tests running side by side queued on that
  row's lock; some waited past the 15 s connection limit.
- **Shared usernames.** Many tests named their users "owner" and "member".
  Usernames are unique, so a second test taking "owner" waited on the
  first test's transaction.
- **A clock read after the work.** Poll ends were compared with the time
  after the poll was made, within 5 s; a slow moment took 6.
- **A ring shorter than a request.** The declined-call test let a call ring
  for 50 ms and declined it over HTTP; on a busy machine the ring was over
  first, and the decline counted for nothing.
- **Calls outliving their test.** Calls live in one process for the whole
  suite. A test leaving one ringing had it end later and write its line
  after the test's database was gone: errors in the log, now and then a
  failure in the next test.
- **Client state between tests.** A spy's list not emptied before each test
  (search), a read position saved by the last test's unmount (text channel),
  a conversation list left with unread counts (social), a ring stopped by
  the last test's reset counted in the next (calls), and the whiteboard's
  pending send timer, which a reset did not clear (whiteboard).
- **A handler set after drawing.** The community connection kept its
  "removed" handler in a ref set by an effect, which runs after the page is
  drawn. A removal arriving just as the community's name showed reached the
  handler from before the name, and the page said "Community not found"
  instead of "You are no longer in Ekip". Rare in the app, but real.
- **The e2e accounts' data piled up.** Each run made new communities and
  saved messages for the same two accounts: 49 communities after a few
  weeks, and checks of empty lists that held only on a fresh database.
- **Fixed pauses in e2e.** 29 `waitForTimeout` calls: some prove that
  nothing happens for a while or measure a span, and are right; others
  waited for an animation to end, a fixed time whatever the machine.

## Decision

- Metrics can be turned off (`config :nosilence, Nosilence.Metrics,
  enabled:`); the test config turns them off, and the metrics tests (run on
  their own) turn them on.
- `username_fixture(user, base)` gives a unique username starting with
  `base` and returns it. Tests that are about usernames themselves and take
  fixed ones (social, profiles, the social controller) run on their own.
- Times are checked against a span: from before the work, to after it.
- The declined call rings for 500 ms, and the test waits for the other
  member's ring to end instead of sleeping.
- Writing a call's line runs under a `Task.Supervisor`
  (`Nosilence.TaskSupervisor`), not a bare task: on shutdown the write is
  waited for. The call tests, at their end, drop the calls left and wait for
  the writes under way.
- The client tests reset what they share before each test; the whiteboard's
  reset clears its timer, which is right in the app too (a piece of a board
  that is gone never goes out).
- The connection's "removed" handler is set in a layout effect, as the page
  changes.
- Each e2e run first deletes what the two accounts own from earlier runs
  (communities, group conversations, saved messages): `sweep()`.
- A `settled(page)` helper waits until no transition or animation runs
  (endless ones aside), then two frames. It replaces the pauses before
  screenshots and measures. Moving a category waits for the order it makes.
  A pause that shows something does not happen stays, with that said.
- Every test file compiles without a warning.

## Consequences

- The server suite passed five random orders in a row with no error in its
  log; the client suite five shuffled orders after the last fix. Three full
  e2e runs found two scenarios that only worked because a fixed pause also
  gave the app time to start: they now wait for the composer before a
  shortcut. The last full run passed 92 of 92.
- `E2E_DEBUG=1` prints a failure's whole message: what was waited for.
- A test that writes to a hot shared row (a counter for the whole server)
  has to opt in to it. New tests should take `username_fixture` for names.
- Running the e2e suite in CI is still to come (ROADMAP, Deferred): it needs
  the whole stack (Postgres, LiveKit, storage) in the CI runner.
