# ADR 0102: Who is online, while the connection is lost

- Status: accepted
- Date: 2026-12-15

## Context

ADR 0101 added a notice for a lost connection. Two gaps remained:

1. **Statuses looked current when they were not.** The members column, the
   Friends list and Catch up's Activity card kept showing people as
   online, idle or busy from before the drop. Nobody's status is known
   while the connection is gone.
2. **A channel could stay empty.** If the browser went offline while a
   channel's messages were loading, the first page failed. The latest page
   was asked for again only after a socket reconnect. Chromium's offline
   mode, and short drops in general, do not always close the socket, so
   the list stayed a skeleton after the connection came back. A tour
   reproduced it in 3 of 10 openings. It was also why the new
   `63-offline` scenario failed once.

Burak chose this as the next step.

## Decision

1. **Statuses are shown as unknown while the connection is lost:**
   - `ConnectionNotice` marks the page with `data-connection="lost"` on
     `<html>` while its notice shows, after the same 1.5 s grace.
   - CSS turns every status dot (`.avatar .presence`, `.presence-dot`)
     grey and fades the lists of who is around (`.members`,
     `.catch-up-friends`, `.friend-rows`) to 55%.
   - When the connection is back, the server sends the fresh presence
     list on rejoin and the page returns to normal.
   - One attribute on the page covers every list, so no list needs its
     own code.
2. **Back online, the channel asks again.** `TextChannel` counts each
   return through `useConnectionBack` (`backOnline`) and reloads its
   latest page and pins, as after a reconnect. "Could not load messages."
   is cleared with "Could not connect.".

## Consequences

- Unit test: a page that failed offline loads when the connection is
  back. It fails without the fix. The connection test also checks the
  page mark.
- `63-offline` checks that the members column fades and comes back. It
  now waits for the messages before going offline, so it no longer
  depends on load timing.
- After a reconnect the latest page may be asked for twice, once for the
  socket's rejoin and once for "back online". The answers are reconciled,
  so nothing is shown twice.
- Other screens that load once on opening (settings sections, ADR 0100)
  refresh when they are opened again, not when the connection returns.
