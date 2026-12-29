# 0183: A failure stays where it happens

Date: 2026-12-29

## Context

A look over the whole app for weak places. Two were tried and proven:

- The client had no error boundary. A friends list with one unexpected row, or
  the call's code not loading, left an empty page, and ended a call with it.
- The server's five workers (reminders, scheduled messages, events, ownership,
  retention) crashed while the database was away. After 18 seconds their
  supervisor gave up, and the web server runs under the same one.

Read in the code:

- One scheduled message that raised stopped the round, and stood first again
  in the next one: nobody's later messages went.
- No limit on communities, conversations, invites or channels made.
- 28 foreign keys without an index: deleting a message, a channel or an account
  read whole tables.

## Decision

**Client**

- `Guard` (an error boundary) around each part of the page: the side, the main
  column, the right column, each dialog. In place of a page or a column: a word,
  "Try again" and "Reload the app". Going to another page starts afresh. A
  dialog closes and a notice says so.
- The call has its own. What fails on its stage goes away and the talking goes
  on. The call itself failing ends it, with a notice.
- The call's code is asked for three times over 2.5 seconds.
- Nothing about the error is sent anywhere.

**Server**

- `Steady.run/2` and `Steady.each/3`: a failure of work done on a clock is
  caught, logged and left for the next round; one item does not stop the
  others. The log has the kind of error and the function, never the message,
  which may quote what was being written.
- A scheduled message that raises is set aside as "failed", which its author
  sees and can send again. Without the database it waits as it is.
- Each retention step runs by itself. If one failed, all are tried again in ten
  minutes, not a day later.
- Limits, all configuration: 10 communities an hour and 50 owned, 30 new
  conversations an hour, 30 invites in ten minutes and 100 active in a
  community, 200 channels in a community. What exists stays.
- The indexes, partial where the column is mostly empty.

## Consequences

- The counts are read before the insert, not locked with it: two requests at
  the same moment may go one over. The rate limits keep that small.
- The limits on numbers do not count what a person joined, only what they own.
- More indexes make writes a little slower.
- The scenario `108-one-part-fails` covers the client. `steady_test.exs` runs
  every worker without a database.
