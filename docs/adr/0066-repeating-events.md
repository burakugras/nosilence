# ADR 0066: Repeating events

- Status: accepted
- Date: 2026-12-12

## Context

Scheduled events (ADR 0045) were one-off; repeating ones were deferred because
they need repeat rules, time zones and summer time. A weekly game night had to
be planned again every week. Burak chose to build them next.

## Decision

Burak's choices: all four recommended options.

1. **Every day, every week, every two weeks, every month.** Monthly is the same
   weekday of the month as the first time ("the second Tuesday"); a fifth one
   means the last. That avoids the 31st that some months do not have.
2. **One card per series; it moves on.** `community_events` keeps one row with
   `repeat`, `time_zone`, `series_start` (the first time) and `repeat_until`.
   `starts_at` is the next time. When a time ends (by itself, or "End this time"),
   the row moves to the next time after now, keeping its length; missed times
   (the server was away) are skipped. Moderators can "Skip this time" on a time
   that is not on. Changing the start, the rule or the zone starts the series
   again from the new start. Deleting deletes the series.
3. **Interest is kept for the series.** Those interested are told when each time
   starts, until they take their interest back.
4. **No end, or a last day.** The form has "Last day (optional)", a date on the
   series' calendar. After it, the event ends like a one-off one.

**Time zones.** The rule follows the wall clock of the creator's time zone (the
browser's IANA name, such as `Europe/Berlin`), so a 21:00 event stays at 21:00
when summer time starts or ends. A time in the spring gap moves to just after it;
one that happens twice in autumn is the first. The server gets the time zone data
from the `tz` package (Apache-2.0, no dependencies, IANA data built in; it does
not update itself over the network). Cards show times on the reader's clock; the
rule's words ("Every week on Tuesday") are on the series' clock.

## Consequences

- One row per series keeps the 50 open events limit meaningful and the list short.
  The flip side is that one time cannot be changed on its own (only skipped).
- The time zone data is as new as the `tz` release; a country changing its rules
  needs a dependency update.
- Home's upcoming list marks a repeating event with a small repeat icon.
- Tests: the rule (summer time in Berlin, every day, every two weeks, after a
  gap, monthly and "last", the last day, the spring gap); moving on (by itself and
  by hand, length and interest kept, ending after the last day), skipping (not
  while on, not the last time, not by members), turning the repeat off, the API;
  the form and the card; an end-to-end scenario (`46-repeating-events`).
