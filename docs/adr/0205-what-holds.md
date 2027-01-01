# 0205: What a moderator decided holds

Date: 2027-01-01

## Context

The fifteenth robustness round followed a moderator's decision until after it was made: does it still hold when the person leaves and comes back, is a moderator themselves, or has something in hand that needs no account? Each point was reproduced first.

1. **Who reported me?** A moderator saw reports about themselves, with the name of who made them, and could dismiss them.
2. **A timeout ended by leaving.** It was kept with the membership; leaving and using any invite gave a fresh one.
3. **A timed-out moderator kept all their powers**: only writing and voice were refused. They could ban, pin, delete others' messages, or make a webhook and write through it.
4. **A webhook outlived its maker.** Its link needs no account, so a moderator who was banned could go on posting in the community.
5. **A NUL character was an error of the server.** The name or the title of a webhook's post with one raised an error in the database.
6. **A group's place stayed taken** by someone who had left the community.
7. **Two at once.** Two moderators who closed one report both logged it, and a vote could still be counted just after a poll was ended.

## Decision

**Nobody sees, counts or closes a report about themselves**, the owner included. If nobody else runs the community, a report about its owner is refused and says why, instead of waiting where no one will see it.

**A timeout is put aside** when someone goes, whichever way, and is there again when they come back (`community_kept_timeouts`). The daily clean-up deletes those that are over.

**A timed-out moderator only looks**: reading, the log, the list of reports, and leaving. The list names what is allowed, so a new action is refused until someone decides otherwise.

**A webhook's link stops with who holds it.** Holder is whoever made it, or renewed it last. Removed or banned, their links take nothing more and the channel's webhooks say so, until a moderator makes a new link. While they are timed out, their links are refused as well. Leaving on one's own, or no longer being a moderator, stops nothing: that is no decision against them, and the service behind the link should not fall silent.

**A request with a NUL character is refused** before anything looks at it (`Plugs.NoNul`): one place instead of each field.

**Who leaves gives up their places** in the groups still open. Their votes in polls stay.

**Turns**: closing a report runs one at a time per community (ADR 0189), and a vote and the end of its poll take turns; the vote looks again whether the poll is open.

## What this does not do

A timeout does not follow someone to another account. Who reported is still shown to the other moderators, who need it to judge.

## Checked by

Server tests for each point.
