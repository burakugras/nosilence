# 0215: An open app stays true

Date: 2027-01-02

Amends: [ADR 0056](0056-catch-up.md) (when the cards of Home are asked for again), [ADR 0106](0106-polish-round-17.md) (who is told of a new name), [ADR 0193](0193-after-the-fact.md) (what is told of a deleted message)

## Context

A twenty-second round for sturdiness asked one thing: does an app left open show the same as one just opened? Two windows of the same account stood next to each other, one open all along and one loaded anew after every change, and what a screen reader would be told was compared. More than a hundred kinds of change were tried, by the person, by another member and from another device.

**Others, by an old name**

1. A new display name or picture did not reach an open Home, the friends, the head of a conversation, the lobby or the messages already shown.

**Words that were gone, or had changed**

2. A reply went on quoting the old words of an edited message, and the words of a deleted one.
3. Home and the lobby went on showing the words of a deleted or edited message.
4. A message whose thread remains kept its reactions once it was deleted.
5. Editing or pinning the first message of a thread took the thread from under it: "2 replies" was gone until the channel was opened again.

**Counts of what was no longer there**

6. The inbox, the rail, the channels and the places pinned to the sidebar went on counting a deleted message, and a thread its deleted reply.
7. The rail counted the replies of a followed thread as unread messages of the channel.
8. A card marked read on Home did not come back when something new was written there.
9. While messages came faster than one in 0.8 seconds, Home put off asking for what is new every time, and so never asked.

**Changed elsewhere**

10. An offer of ownership that was withdrawn stayed on Home, and a new one did not appear there. Renamed or deleted channels and communities stayed on Home too.
11. A block, a friendship accepted or a thread followed on another device did not show.
12. A friend who deleted their account stayed in the list of friends, and the messages deleted with the account stayed in the open conversation.
13. In the settings of a community, the members, bans, log, invites and webhooks stayed as they were when opened. The box with the community's name kept the old name, so that *Save* would have undone the change of another moderator. The box with one's own name did the same between two devices.

**Lost**

14. Right after a message was scheduled, editing it did nothing: the box closed as if it had been saved, and the old words went out at the set time. The server's answer did not say which community the message goes to, and the app, not knowing which key seals it, gave up without a word. Once the list had loaded again it worked, which on a fast connection takes a few hundredths of a second.

## Decision

**Whoever's app may show something is told that it changed.** The new events go to a person's own topic, except `person_changed`, which also goes to their communities:

| Event | To whom | What it says |
| --- | --- | --- |
| `person_changed` | friends, who they have a conversation with, their communities | the name and the picture shown to them already |
| `account_deleted`, `messages_gone` | friends and who they have a conversation with (communities were told before) | whose account, and whether the messages went with it |
| `message_changed` | members of the community | the ids of the message and the channel |
| `places_changed`, `offers_changed` | members of the community | nothing more |
| `moderation_changed` | its owner and moderators only | the id of the community |
| `thread_followed` | the person's own apps | the ids, and whether it is followed |

**An event gives no one anything they could not ask for before.** It says what to ask for again, and the answer passes the same checks as always. Members do not learn that something was done by moderators, and nobody is told of a block: the app of who blocked is told, and no other.

**Deleted words go at once,** before the server is asked for what is there instead.

**What a live event leaves out is not taken as gone.** Live events carry neither the reactions nor the state of the thread, since those differ from person to person. What is shown stays, until a page from the server says otherwise.

**A box that was not touched follows; one being written in does not.** What somebody is writing is never replaced.

**An answer to a change says the same as the list does,** and an app that cannot do what was asked says so and keeps what was typed.

**Waiting has an end.** Several changes close together are still one question, but Home asks after 4 seconds at the latest and the list of conversations after 2, however steady the stream is.

## What follows

- Apps from before this one do not listen for the new events and go on as they did.
- A deletion makes the open apps of a community's members ask for their counts again, but only those that count something unread. A new name is limited to what changing a profile is limited to.
- The reactions of a deleted message whose thread remains are no longer drawn. The server had deleted them already.

## Tried too, and sound

Groups (name, members, leaving, keys), pinned messages, polls and votes, reactions, slow mode, categories and the order of channels, the topic of a channel, announcement channels, events, roles, timeouts, notification levels, reading on another device, saved messages and reminders, pinned places and the status: both windows showed the same. Someone removed from a community reads "You are no longer in …" and, once loaded anew, "Community not found"; this is as meant (ADR 0105).

## Checked by

`server/test/nosilence_web/gateway/still_true_test.exs` (who is told, and that nobody else is), `messageHistory.test.ts`, `communityList.test.ts`, `catchUp.test.tsx`, `soon.test.ts`, `moderationChanges.test.ts` and the tests of the inbox, the pinned places, the offers and the display name, and the scenario `140-still-true.mjs`, in which four windows stay open while someone is renamed, edits, deletes and leaves for good.
