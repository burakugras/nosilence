# 0204: What is in use is not taken over, and done once

Date: 2027-01-01

## Context

The fourteenth robustness round looked at two places not tried before: what people in a call send each other directly, and a repeating event that two people act on. ADR 0185 made sure nonsense from a changed app is dropped; here the messages were well formed. Each point below was reproduced first.

1. **A whiteboard or a video could be taken over.** Of two opened at once the earlier one stays, but when it was opened is its opener's own word. A changed app that said "at zero" replaced the board everyone was drawing on, or the video everyone watched, and was then the one who may end it. A video could also be taken by using its number.
2. **Under someone else's name.** Who opened the board or plays the video was shown by the name in the message.
3. **Without end.** Nothing limited how much one person sends. A thousand notices of a saved clip played a thousand sounds, and a board took any number of lines, while every point drew them all again.
4. **One file in place of another.** Opened files were kept by their id alone. A video sent into a call could name the id of someone else's file with a key of its own, and once opened would have been shown in that file's place.
5. **A week went missing.** When two moderators ended the same time of a weekly event, or one pressed twice, the second ended next week's, which nobody saw. Skipping did the same.

## Decision

**What has settled stays.** A board that has been here for 15 seconds, or a video for 10, is not replaced; before that the earlier one still stays. Someone who comes back to a call that went on without them takes what the others have.

**Names come from the call**, whose server says who is who.

**One gate for the call's messages** (`voice/callData.ts`): a person may send 600 at once and 80 a second, over all topics; the rest is dropped. Drawing takes 20 a second. A person's clips are told at most every five seconds. A board takes 3000 lines and says when it is full; what is lost at the gate is asked for again (ADR 0169).

**Finished lines are painted once** and kept as a picture; only the line being drawn is drawn again. On a full board, 1600 by 900 pixels, a change went from 191 ms to 16 ms (measured on the development machine, in a browser without a screen).

**A file is known by its id and its key.**

**Who acts on an event says which time they mean**, the start they were shown. If it has moved on, nothing happens and it counts as done. Changes of one event take turns (ADR 0189), the clock's own as well. An app that does not say the time works as before.

## What this does not do

Anyone in a call may still erase single lines, as ADR 0133 decided; so a changed app can erase them all. Blocking does not remove someone from a call. In a call of two, the board of whoever was alone can be replaced in the first 15 seconds after the other joins.

## Tried too, and sound

Link previews reach only public addresses, also after redirects and when the name's address changes in between; repeating events keep their hour through summer time, in gaps and on the hour that comes twice; lines on a shared screen already had their limits.

## Checked by

Unit tests for each point, and E2E "not taken over": in a real call an app that lies about its board does not replace the one in use (it does with the check taken out), and three ends at once move a weekly event one week.
