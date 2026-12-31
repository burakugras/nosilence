# 0200: A call ends whole

Date: 2026-12-31

## Context

The eleventh robustness round asked three questions earlier rounds had left open, each tried on the running app or server.

1. **Does an app that stays open grow?** Pages, settings, the invite window, emoji, GIFs, the inbox, the media gallery, pins, saved messages, threads, events and the quick switcher were opened again and again: nothing kept growing. Calls did. Every call left its encryption worker running, one for each call until the app was closed. Such a worker is a thread of its own, and **it still held the keys of the call that had ended**. LiveKit's room was disconnected but never disposed, and only disposing ends the worker.
2. **Can someone reach another community's things through their own?** The owner of one community asked with that community in the path and another one's emoji, sound, sticker, report, member, category, channel or message in the rest. Everything was refused, each time as the thing itself being unknown.
3. **Answers in the wrong order.** With the first request the slowest, channels and communities were switched faster than they loaded, and a message was sent just before leaving. What was on screen was always the last place chosen; the message and the draft stayed where they were written.

## Decision

**A room is disposed with its call** (`voice/roomEnd.ts`). It happens a moment after the call leaves the screen, since React may put the same call back at once, and a disposed room cannot be used again. A room made while drawing, for a call that never came on screen, goes as well.

**The call's keys are let go by the app itself** (`MlsKeyProvider.forgetKeys`). LiveKit 2.24.1 can keep the object of a disposed room: its clean-up registry holds the reason it was ended with, whose stack trace holds the room. The room's own key list would stay with it. Now the keys are taken out of it, and a key that arrives late is not taken in.

## Considered

- **Reaching into LiveKit's clean-up registry** to free the object too: it is private and would break without notice. What stays is measured at about 0.2 MB a call, without keys, worker, connection or microphone.
- **One worker for all calls**: it would keep the keys of one call beside those of the next.

## Also

- The authorization probe (ADR 0148) sent its thread reply under a wrong name, so reading a thread was never probed. It is now.

## Proof

Server test `mixed_ids_test.exs`, each request with a control that succeeds; client tests `roomEnd.test.tsx` and `keyProvider.test.ts`; end-to-end scenario 127 "calls end whole", which fails without the change.
