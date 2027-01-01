# 0206: What is half done is not lost, and nothing stays open

Date: 2027-01-01

## Context

The sixteenth robustness round looked at work cut off in the middle: going elsewhere, closing, a store that is away, a device pulled out.

1. **A voice message was lost** when it could not be sent, when the user went to another channel while recording or before sending, and when it was sent during slow mode's wait: three minutes of speech gone, in the last two cases without a word.
2. **The microphone stayed on.** Closing the settings while the microphone test was still opening it left it on for as long as the app ran; so did a recording that could not start.
3. **A microphone pulled out** while recording was not noticed: the clock went on over silence.
4. **An upload on a dead connection never ended**, and the box stayed closed with every message after it waiting.
5. **Closing the page** in the middle of sending lost the message without asking.
6. **What failed after the user had gone elsewhere** was never said, and sending it again could make a second message.

## Decision

**A voice message is part of the draft** (ADR 0158), in memory only, like the words. What was recorded stays in its channel until it is sent or deleted, with the same mark in the list. Leaving while recording ends the recording and keeps it, unless it is shorter than a second. Escape gives up what is being recorded, no longer what is finished.

**One way to open a microphone outside a call** (`voice/openMicrophone.ts`): whatever fails on the way closes it, and it says when the device is gone. A recording then ends by itself with what was said.

**An upload is given up after 30 seconds without any progress**, not for being slow. `XMLHttpRequest` tells the two apart; `fetch` does not.

**The browser asks before closing** while a message is on its way, or a voice message is being recorded or waits (`communities/onTheWay.ts`). Words alone do not ask. The desktop app waits for messages on their way before it quits (at most 1.5 seconds) or restarts into an update (at most 10).

**What failed is said wherever the user is**, and keeps its number (ADR 0196) also after looking elsewhere.

## What this does not do

Drafts still end with the page: nothing written is put on the disk. An upload cannot be stopped by hand.

## Checked by

Unit tests for each point, seen to fail before for the microphone, and E2E "not lost half way": a recording left half way, and one the store did not take, are there again and arrive once.
