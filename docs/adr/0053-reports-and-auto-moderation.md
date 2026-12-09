# ADR 0053: Reports and automatic moderation

- Status: accepted (part 1 done: reports; part 2 to come: slow mode and a word filter)
- Date: 2026-12-10

## Context

Bans, timeouts and the moderation log (ADR 0034) let moderators act, but only
on what they happen to see themselves. A real community needs its members to
be able to tell the moderators about a message or a person, and some help
against floods and words a community does not want.

Text is sealed with the community's key (ADR 0030). The server keeps an
escrow of keys (ADR 0032), but Burak means to return to true end-to-end
encryption, so nothing new may depend on the server reading messages.

## Decision

Burak's choices (all as recommended): reports about things in the community;
a reports box for moderators; slow mode per channel; a word filter that runs
in the apps.

**Part 1: reports.**

- **What can be reported.** A message in the community (not one's own), or a
  member (not oneself): their name, picture or behaviour. Direct messages are
  out: the moderators cannot see them.
- **How.** "Report" on a message (community channels and their threads, not
  direct messages) and "Report…" on a member's card. A category (spam,
  harassment, hate, sexual content, violence, something else) and an
  optional note of up to 300 characters. One open report per person and
  message or member; at most 10 reports an hour per person in each
  community (the limit guards each community's reports box).
- **The sealed copy.** A message report keeps the message as it was stored,
  still sealed with the community's key. Moderators' apps open it, so they
  read what was reported even after it is edited or deleted; the server never
  can. Files are not kept: the copy says how many there were.
- **Who sees what.** Moderators and the owner see the reports and who made
  them. The reported person is not told. The reporter is told, with a
  notification, when their report is reviewed.
- **The reports box.** In the community settings ("Reports"), also in the
  community's menu, with the number waiting next to the community's name for
  moderators. Reports about the same message, or the same member, are one
  card. Its actions: go to the message, close, delete the message, time out,
  ban (the last two through the existing dialogs, with their reason and
  length). An action closes every open report about the same thing, goes to
  the moderation log ("reviewed 2 reports about C: message deleted") and
  tells the reporters. Moderators get a notification of a new report when the
  app is not in front.
- **Keeping.** Closed reports go after 90 days, like the log; open ones stay
  until someone reviews them. A user's data export lists the reports they
  made.

## Consequences

- New table `reports`; endpoints `POST/GET /api/communities/:id/reports`,
  `GET …/reports/count`, `POST …/reports/:id/resolve`; permission
  `:review_reports` (moderators and the owner); user events
  `reports_changed` and `report_reviewed`; log action `resolve_report`.
- A report's note and category are plain text on the server, like a ban's
  reason. The reported message is not.
- A report about someone who left the community can still be closed, or
  have its message deleted, but not lead to a timeout or a ban.
