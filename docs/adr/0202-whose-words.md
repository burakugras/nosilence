# 0202: Whose words they are, and a channel left open

Date: 2026-12-31

## Context

The thirteenth robustness round asked three questions, each tried on the running app or server.

1. **Does any other server process take the rest down with it?** ADR 0201 looked at the two behind calls. Now each of the 120 worker processes of the running server was killed in turn. Every one came back, and the server stayed up. When the one that knows who is online dies, the connections it knew close and the apps join again.
2. **Can a server that lies put words in someone's mouth?** A sealed message is bound to its channel (ADR 0030), not to its author. With only the author changed in the server's answer, a message showed as another person's. A message that was never sealed showed as well, under any name, and notifications did the same.
3. **Does a busy channel stay light?** At most 300 messages stay loaded (ADR 0061), but only those above the view were let go, and others' messages never move the view (ADR 0010). So for someone who left a channel open and went away, everything new piled up below: after 300 messages each key took two to three times as long, and on the way to 2300 the page crashed.

## Decision

**A message says who wrote it, sealed with its text.** The app compares that with the author the server names. If they differ, or if a person's message was never sealed, its content is not shown: "Hidden: it could not be confirmed who wrote this message." Quotes in replies and notifications follow the same rule. Webhook posts (ADR 0123) and call lines (ADR 0110) are never sealed, and still show as what they are. Community notices now carry the author's id for this.

**Under a reader who does not follow, the newest go.** Past the same limit the list turns into "an older part is shown", with the button that leads to the present. The place where they stopped reading stays.

## What this does not do

- It catches changes made by a server or in its database without the place's key. It is **not a signature**: whoever holds the key, a member's changed app working with the server, or the server's owner through the escrow (ADR 0032), could seal a false name. Signing each message with the person's identity is in the roadmap's deferred list.
- Messages sealed before this say nothing about their author, and are shown as before.
- An old message sent once more under its own author's name is not noticed, and the check does not cover the copies in reports and in the edit history.

## Proof

Client tests in `sealedMessages.test.ts` and `TextChannel.window.test.tsx`, a server test in `user_channel_test.exs`, and end-to-end scenario 130 "who wrote it", which fails without the change.
