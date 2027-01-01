# 0208: Nothing in the way, and one answer

Date: 2027-01-01

## Context

An eighteenth round for sturdiness went where the last ones had not: confirming a device and a person, two-step verification, scheduled messages, what the file store keeps, and search by channel. Each flaw was made to happen first.

1. **Confirming a device took a second answer.** The new device commits to its key, takes the other side's, and only then shows its own. While it was sending its own, it still took another answer. The server passes these messages along and decides how long sending takes: it could hold the request, read the device's key, and search for a key of its own that gives the emoji the other screen shows. Those 42 bits are safe only if nobody can search after seeing the key. Verifying a person had the same gap.
2. **A request that was left open blocked the next.** When the new device was loaded again, the confirmed one kept to the old request and did not see the new. A button pressed twice made two keys, and the emoji never came.
3. **Two hundred waiting messages stopped everyone's.** The worker takes the 200 scheduled messages due first. Those a slow channel refuses stayed first: four accounts could keep every scheduled message on the server from going.
4. **A deleted file could be put back.** An upload link works for ten minutes. A file uploaded, sent, deleted and put back stayed in the store for good, and counted nowhere. Deleting also gave back the day's 500 MB, so there was no limit at all.
5. **Two-step verification turned on twice.** Pressed twice, the second request replaced the recovery codes the first had shown: the ones written down did not work.
6. **An owner who could not run their community.** Someone timed out could be handed a community. Nobody can end an owner's timeout.
7. **`in:#общий` found nothing.** ADR 0196 folded "й" and "é" in what is typed, but the channel's name was folded by the database, which knows only the Turkish letters.
8. **The download of one's data** left out scheduled messages, reminders and notification settings.
9. Smaller: changing a scheduled message as it went, and verifying a person who is not there, were server errors. The limits on saved messages, reminders and scheduled messages could be passed with requests sent together.

## Decision

**One answer.** The device closes the exchange before it shows its key, and the encryption module itself refuses a second one. A request nobody took up makes way for a new one (from the same person, when verifying), and ends after two minutes; one that is under way is never pushed aside.

**What has to wait is out of the line** until it may go (`try_at`).

**Every deletion is done twice**: at once, and again by the daily clean-up, once no upload link can work any more. The row of a deleted file stays for the day it counts for, without its message, and then goes; with the account it goes at once.

**The rest**: turning two-step verification on, the limits and changes to a scheduled message take turns (ADR 0189); taking a community over ends a timeout; channel names are folded by the same code as the query.

## What follows

Deleting files no longer gives back the day's 500 MB; it gives back the 2 GB as before.

## Tried too, and sound

Recovery of two-step verification, reset links and sign-in tickets against each other; Google sign-in for an address someone else registered; handing over while the owner withdraws; the key versions of a place; the client's address behind a proxy; link previews from a site that never ends its headers (the HTTP library stops at 256 KB).

## Checked by

Server tests, one for each flaw, seen failing first; the change of a message as it goes on real connections of its own. Client tests for both exchanges, also seen failing, and the module's refusal. In the browser, a new device that is loaded again in the middle of being confirmed.
