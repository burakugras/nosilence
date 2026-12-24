# ADR 0130: Declined calls are not missed

- Status: accepted
- Date: 2026-12-24
- Amends: [ADR 0112](0112-polish-round-22.md) (missed calls in the inbox)

## Context

A call the user turned down was counted as missed, because the server kept
only who was in a call. It came into their inbox and badge, with a missed
call notification and a red "Missed call from Ayşe" line. Burak chose that
a declined call stays out of the decliner's inbox, and that the caller is
not told it was declined.

## Decision

**The server keeps who declined.** A call remembers who pressed Decline
while it rang for them. Its line stores them as `declined_ids`; someone who
declined and then joined after all counts as in it.

**Only each person learns about themselves.** `declined_ids` never leaves
the server. A conversation message's payload drops it and says only
`declined: true`, to the member who declined. The live line and a pin
change go out to each member with their own payload; the message list and
the pinned list are made for the one who asks. The caller still reads
"Nobody answered your call". Declining and not hearing it look the same to
them, so declining is never seen.

**For the one who declined:**
- Their line reads "You declined Ayşe's call", in all four languages, with
  the laid-down phone in grey rather than red. Catch up shows the same.
- The call is not in their inbox and does not grow their badge.
- It sends no missed call notification.

A call that rang out, or that the caller gave up on, is missed as before.

## Consequences

- Lines from before this have no `declined_ids` and stay as they were.
- Search results and saved items show a call's line without the
  `declined` flag; the line itself is not searchable text.
- Tests: the server checks that the list never leaves, that only the
  decliner gets the flag, and the inbox. The client checks the wording,
  the grey line and that no notification goes out. E2E 67 now has a call
  A gives up on (missed, in B's inbox) and one B declines (B's line, A's
  "Nobody answered", B's inbox unchanged).
