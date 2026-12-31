# 0201: What breaks underneath does not stay broken

Date: 2026-12-31

## Context

The twelfth robustness round asked four questions, each tried on the running app or server.

1. **Does a server process that dies leave people stranded?** The process that orders a voice channel's key changes was killed with people in the call. They stayed connected with the old key and nobody left to change it: **someone leaving would have kept a key that still opened the call**. The next to join was put alone into a new group, so the call was split without a word. The process that keeps the calls in conversations had the same kind of gap: the call was forgotten while people went on talking.
2. **Does broken data on the device lock the user out?** Broken settings do not. The key store did: one that keeps failing stopped the app at "Check your connection", one that never answers at "Opening your messages…", both for good. Broken keys in a working store opened the app, but no message could ever be read, though the server held a good sealed copy.
3. **Does a long-running server grow?** 300 rounds of connecting, joining and leaving: processes, tables and memory stayed level.
4. **Does a community of thousands work?** With 5000 members every one of them was drawn: 56,000 elements, 1.5 s to open a channel and 53 ms for each key typed.

## Decision

**A call follows the processes behind it.** Each device's voice channel monitors the group's process; when it is gone, the device is told to start over, the path a broken key already takes (ADR 0186), and all meet in one group with fresh keys. A call in a conversation also monitors `Nosilence.Calls`; when that starts again, each device still in the call says so, and the call goes on with who started it, since when, and everyone's state. Membership is asked again on the way: someone no longer allowed is out. Ringing is not taken up again, and a card for a call that no longer rings goes away.

**A key store that does not work is left alone until the next start.** Reading is tried twice, and no longer than four seconds. Then the app goes on from memory and gets the keys as a new device would, from the user's own vault. Nothing is written to the failing store, since it may still hold this device's identity. Signing out still tries to remove the keys from it.

**Keys read from the device are checked**: the right sizes, and a public key that belongs to the secret one. The app opens without waiting for the pair to be checked, as that needs the encryption module (1.5 MB). Broken ones are replaced with the server's sealed copy; a sound identity beside them stays.

**Long lists of people are drawn a hundred at a time** (`ui/growing.tsx`), more as the end nears, by wheel or keys. Counts are of everyone, and the search looks through everyone. The same community now takes 0.43 s to open, 10 ms a key and 1,300 elements.

## Considered

- **Keeping the group's state elsewhere**, to go on after a crash: it would have to be copied at every step, and a copy that lags is worse than fresh keys.
- **Clearing a key store that fails**: it would lose the device's identity over what may be a passing fault.
- **Drawing only the rows on screen** (a virtual list): rows have different heights, and find, keys and screen readers would each need work. Growing keeps the page's own list.

## Also

- In the members list of the settings, "online" and "offline" were read out in English in every language.

## Proof

Server tests in `voice_channel_test.exs` and `call_test.exs` kill each process; client tests `keyStore.test.ts`, `accountKeys.test.ts`, `conversationCalls.test.tsx` and `growing.test.tsx`; end-to-end scenarios 128 "broken key store" and 129 "large community".
