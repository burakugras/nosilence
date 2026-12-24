# ADR 0132: Community statistics for the owner

- Status: accepted
- Date: 2026-12-24
- Builds on: [ADR 0009](0009-limits-retention-and-account-rights.md) (retention), [ADR 0011](0011-network-measurement-and-webhooks.md) (anonymous metrics)

## Context

An owner wants to know whether their community is alive: who comes, when
people talk, which channels matter. The server cannot read messages, but it
knows when and where each was written. Burak chose four parts: active
members, messages and the liveliest channels, time in voice with the
busiest hours, and members coming and going.

## Decision

**What is recorded, beyond what exists.**
- `voice_sessions`: who was in which voice channel, from when to when. The
  voice gateway channel starts one on joining and ends it in `terminate`.
  One left open (the server stopped) counts at most 12 hours.
- `membership_changes`: that someone joined (with the invite they used) or
  left (left, removed or banned). Who is not stored.
- Both are deleted after 90 days by the daily retention run.
- Direct calls are not counted.

**What the owner sees.** Community settings → Statistics, owner only
(`:view_stats`; moderators and members get 403), over the last 30 days:
- tiles: members now (+joined, −left), active this week (and in 30 days),
  messages (and per day), time in voice (and the busiest hour);
- active members, messages and minutes in voice per day, and minutes in
  voice by the hour of the day;
- the five liveliest channels (voice channels' chats too) and the five
  invites people came by (who made each, whether it still works).

"Active" means wrote a message or was in a voice channel that day. Days and
hours are the owner's: the app sends its UTC offset, and the server splits
each voice session into the hours it was spent, so an evening past midnight
lands on both days.

**How it is drawn.** One series per chart, in the accent colour: columns of
at most 24 px with a 4 px rounded top, from one baseline, a hairline at the
top of a round scale (1, 2, 2.5 or 5 times a power of ten). Hovering a column,
or the arrow keys once the chart is focused, shows its value; screen readers
hear it, and every value is also in a "Show as a table" list. Numbers follow
the app's language.

## Consequences

- Personal data grows a little (who was in voice when); it stays on the
  server, is shown only as totals, and is gone after 90 days.
- The numbers are as of opening the section; they do not update live.
