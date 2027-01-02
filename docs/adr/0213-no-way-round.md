# 0213: No way round

Date: 2027-01-02

Amends: [ADR 0034](0034-bans-timeouts-and-moderation-log.md) (who can be banned), [ADR 0205](0205-what-holds.md) (what ends with a decision against someone)

## Context

A twentieth round for sturdiness asked whether a rule can be passed by another way: by doing many things at once, by taking something back, by leaving first, or by sending a value nobody would type. Each flaw was made to happen first.

1. **Slow mode.** Of eight messages sent at once all eight went. Deleting one's own message let one write again straight away, since the wait was counted from the messages still there.
2. **Limits.** Channels, categories, invites, webhooks, events and owned communities were counted before the new one was saved, so requests sent together passed the limit (203 channels of 200, 15 webhooks of 10). Emoji, stickers and sounds were counted when an upload began, so many could be begun and then all finished: 55 emoji of 50, one after another.
3. **Two orders of the channels saved at once** locked each other in the database, and one ended in a server error.
4. **Leaving first.** Who wrote something and left could not be banned, nor their messages deleted with a ban, and they could come back with any invite.
5. **The invites of someone banned or removed** went on working.
6. **A community nobody took over** after its owner deleted their account was deleted, but the files of its emoji, stickers and sounds stayed in the store for good.
7. **A key version larger than the database holds**, at the end of an upload or in a search, was a server error and not a refusal.

## Decision

**The pace is a note of its own.** Slow mode keeps one row for a person and a place (a channel or a thread) with the time they last wrote there. One statement looks and writes, as the last check before the message is saved, so one of many goes; and the note stays when the message does not. It holds no content, and goes with the daily clean-up once it is older than the longest slow mode.

**A limit is asked in turn** (ADR 0189), where the new thing is saved. For files it is asked again when the upload is finished.

**Who left can be banned**, from the card their message opens and from a report. This is only for people who left a trace in the community: a message, a report about them, or a line in the moderation log. For anyone else the answer is the same as for an account that does not exist, so a ban cannot be used to find out who has one.

**Invites end with a decision against their maker**, as webhooks do (ADR 0205): a ban or a removal revokes those they made. Leaving on one's own, or no longer being a moderator, does not; others may be relying on the link, and the owner sees it in the list. The question before a moderator is banned or removed says so.

**A community ends one way**, whoever decided it: its owner or time.

**The ban opens by the name it is about.** From a message's card it opened at the left edge, over the channel list, for members as well.

## What follows

The wait of slow mode starts anew for everyone at the moment of this update, once. Who was given a link by someone banned since needs a new one.

## Tried too, and sound

Every route of the API with odd values in every field: numbers out of range, lists in lists, maps for text, dates far away.

## Checked by

Server tests, one for each flaw, seen failing on the old code; those for requests sent together run on a real database with many connections. Client tests of the ban on a card and of what the questions say. In the browser (scenario 138): a message taken back under slow mode, and a ban for someone who left.
