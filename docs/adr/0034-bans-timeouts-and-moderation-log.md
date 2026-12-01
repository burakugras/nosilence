# ADR 0034: Bans, timeouts and a moderation log

- Status: accepted
- Date: 2026-12-01

## Context

Moderators and the owner could remove someone (ADR 0012), but a removed member could
join again at once with any valid invite, and there was no way to calm someone down
for a while. Nobody could see afterwards who had removed whom.

## Decision

Burak's choices: 1B, 2A, 3A, 4B.

**Who (3A).** The same rule as removing someone: a moderator acts on members, the
owner on everyone else (`Communities.act_on/4`). New `Policy` actions: `:ban_member`,
`:timeout_member`, `:view_moderation_log`, all for moderators and the owner.

| Action | member | moderator | owner |
| --- | --- | --- | --- |
| Time out, ban | | lower roles only | everyone else |
| See and lift bans, read the moderation log | | yes | yes |

**Ban (1B).** Banning removes the member, closes their voice and live connections
(like a removal), rotates the community key (ADR 0030) and keeps a row in
`community_bans`, so an invite answers "You are banned from this community." The
moderator can also delete what they wrote in the community in the last hour, 24 hours
or 7 days, with their files; open pages drop those messages at once
(`messages_deleted`). An optional reason (at most 300 characters) is seen only by
moderators and the owner. Bans are listed in Community settings → Bans, where they
can be lifted; the person then needs a new invite.

A ban is tied to the account: a new account can still join. Banning by IP address
was not chosen: it is unreliable (shared and changing addresses) and against our aim
of keeping as little about people as we can.

**Timeout (2A).** `memberships.timed_out_until`. Until then the member reads but
cannot write, edit, react, type or join voice: `Communities.authorize/3` refuses
`:send_message` and `:join_voice` with `{:timed_out, until}`, and the API answers 403
with `timed_out_until`. A timeout disconnects them from voice. Lengths: 60 seconds,
5 and 10 minutes, an hour, a day, a week. It can be ended early ("Remove timeout").
The member's message box gives way to a note with the end in their own time, and
comes back by itself when it ends. Moderators see a clock next to them in the members
column and the end on their card. The change reaches open pages through
`member_updated`.

**Moderation log (4B).** `moderation_actions`: removals, bans, unbans, timeouts and
their early ends, with who did it, to whom, when, the reason and details (a
timeout's end, how many messages a ban deleted). Community settings → Moderation log
shows the latest 200 to moderators and the owner. Lines are kept for 90 days
(`Nosilence.Retention`); deleted accounts become "Deleted user". The data export
(ADR 0009) holds the lines by or about the user.

## Consequences

- `Nosilence.Moderation`, `ModerationController`: `GET /communities/:id/bans`,
  `PUT|DELETE /communities/:id/bans/:user_id` (`reason`, `delete_messages`),
  `PUT /communities/:id/members/:user_id/timeout` (`seconds`, `reason`),
  `GET /communities/:id/moderation-log`. Members carry `timed_out_until`.
- Client: `api/moderation.ts`, `ModerationPopover` (from the member card and the
  members list), `ModerationSections` (Bans, Moderation log), `timeouts.ts`.
- e2e: `17-moderation`.
- A new retention period (moderation log, 90 days) for the legal review (ADR 0009).
