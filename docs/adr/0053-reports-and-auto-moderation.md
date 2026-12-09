# ADR 0053: Reports and automatic moderation

- Status: accepted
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

**Part 2: slow mode and the word filter.**

- **Slow mode.** Per channel (voice channels' chats too): off, 5, 10 or 30
  seconds, 1, 5 or 15 minutes, or an hour. A member waits that long after
  each message in the channel, and in each of its threads separately.
  Moderators and the owner do not wait. The server keeps to it by time alone
  (the member's last message there), so it needs no content; the app shows
  "Slow mode: one message every 10 seconds" under the box and, after a
  message, a countdown with sending off. It is a calm line, not an error; a
  refusal from the server (another device) starts the same countdown.
  Moderators set it in the community settings ("Auto moderation"); each
  change goes to the moderation log.
- **The word filter.** A list of up to 300 words or phrases for the whole
  community, kept by moderators in the same section. Matching ignores case
  and accents (Turkish letters fold like search) and takes whole words; a `*`
  at the start or end matches part of a word (`spam*` catches "spammer").
  The list is sealed with the community's key, like a message, so the server
  cannot read it; every member's app can, which it needs to apply it. That
  means members can read the list if they look; a server-side filter would
  hide it but would have to read the messages.
- **What it does.** The sender's app keeps back a message, poll or edit with
  a listed word, keeps the text and names the word to change. One that comes
  through anyway (an old or changed app) is hidden in the others' apps
  ("Hidden by this community's word filter", with Show), with its files and
  link card, and its notification says only that. The app that sees it
  arrive reports it (category "Word filter"); one open such report per
  message is kept, whoever's app was first, and they count apart from the
  member's own reports. A word added later hides old messages too, but does
  not report them. It applies to everyone, moderators included.
- **Changing it.** Saving seals the list with the current key and goes to
  the moderation log (not the words). After the key changes, the list keeps
  its old version; a device without that version cannot apply it until a
  moderator saves it again.

## Consequences

- New table `reports`; endpoints `POST/GET /api/communities/:id/reports`,
  `GET …/reports/count`, `POST …/reports/:id/resolve`; permission
  `:review_reports` (moderators and the owner); user events
  `reports_changed` and `report_reviewed`; log action `resolve_report`.
- A report's note and category are plain text on the server, like a ban's
  reason. The reported message is not.
- A report about someone who left the community can still be closed, or
  have its message deleted, but not lead to a timeout or a ban.
- `channels.slow_mode` (seconds) and `communities.word_filter` (sealed) with
  its key version; endpoints `PUT /api/channels/:id/slow-mode` and
  `PUT /api/communities/:id/word-filter`; permission `:auto_moderate`
  (moderators and the owner); event `word_filter_changed`; log actions
  `slow_mode` and `word_filter`; report category `word_filter`. A message
  refused for slow mode is a 429 with `code: "slow_mode"` and the time left.
- The word filter is a help, not a wall: a changed app can send anything,
  which is why the others' apps hide and report it.
