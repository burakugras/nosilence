# ADR 0131: Announcement channels

- Status: accepted
- Date: 2026-12-24
- Builds on: [ADR 0005](0005-communities-and-permissions.md) (roles), [ADR 0053](0053-reports-and-auto-moderation.md) (slow mode)

## Context

A community needs a place for news that does not get lost in chatter: rules
changes, events, patch notes. Roles are fixed (owner, moderator, member), so
custom per-channel permissions would be a large change. Burak chose a switch
on a text channel rather than a new channel kind.

## Decision

**A switch on the channel.** `channels.announcement` (false by default) marks
a text channel as an announcement channel. The owner turns it on and off in
Community settings → Channels, with a megaphone button on the channel's row
(`aria-pressed`, filled with the accent colour when on). Voice channels have
no switch; their chat stays open. Like the rest of the channel layout it is
the owner's: moderators run a community but do not change its structure.

**Only moderators and the owner write.** The server refuses a member's
message there with 403 and `code: "announcement_only"`, in the channel and
in its threads, and refuses to schedule one (`Messaging.writable_channel`).
Everyone still reads, reacts, votes in polls and joins events.

**What members see.** The channel shows a megaphone instead of a hash in the
channel list, the header, its start ("News from the moderators comes here.")
and the settings lists; screen readers hear ", announcements" after its
name. In place of the composer: "Only moderators post in this channel. You
can still react and vote." `TextChannel` takes this as `readOnly`, which
hides the composer like `closed` does but, unlike it, leaves votes and
event joins alone.

## Consequences

- No new notification rule: an announcement notifies like any message, by
  each person's channel level. A moderator can still mention @everyone.
- Custom roles and per-channel permissions stay out; if they come later,
  this switch becomes one of their rules.
