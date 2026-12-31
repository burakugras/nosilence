# 0199: Inviting a friend from the invite window

Date: 2026-12-31

## Context

"Invite people" (ADR 0099) made a link to copy. To invite a friend one had to copy it, find the conversation and paste it there.

## Decision

**The window lists the friends who can be invited**, above the link: picture, status, name and username, with an Invite button. Members of the community and people banned from it are left out. Friends online come first; with more than six there is a field to search. The list is put in order once, as the window opens: one press invites, so nobody may slide under the pointer when a friend comes online or joins meanwhile. Someone who joins stays in their place as "Joined".

**One press sends that friend a link of their own**, good for one use and seven days, as a direct message.

- The message is sealed like any other (ADR 0031). The server knows that an invite was made and that a message was sent, as it did when the link was pasted by hand. It is not told whom the link is for.
- The conversation is opened first, so no invite is made for someone who cannot be written to. If the message is refused, the invite is revoked. If the answer was lost, pressing again sends the same link with the same message number, and the server keeps one (ADR 0196).
- "Invited" lasts for the session, in memory only. It ends when the invite was used or revoked, and with signing out or leaving the community. The copied link's memory now ends then too.

**An invite link in a message opens in the app** when it leads to this server, instead of a new tab or, on the desktop, the browser. The page it opens still asks before joining. Any other link opens outside as before, also one that only looks like an invite.

**In a narrow window** the link row pushed the right edge of this dialog out of sight, the Copy button with it. It now keeps to the width there is.

## Considered

- **Choosing several friends, then one button**: better for a crowd, a step more for one friend. The owner of the project chose one press.
- **Sending the link shown in the window**: its five uses would run out among the friends, and one friend passing it on would use up another's place.
- **An invitation the server knows of** (a row for the friend, with a notification): it would tell the server who invites whom, and needs its own rules against misuse. A message already has them.

## Not changed

- The limits stay: 30 invites in 10 minutes, 100 active in a community, 10 messages in 10 seconds. A friend whose invite met one is named with the reason.
- The link lets in whoever opens it first, as every invite does. It is not tied to the friend.
- An invite whose own answer was lost can still be made twice (ADR 0198). The unused one ends after seven days or can be revoked.

## Proof

Client tests `InviteFriends.test.tsx`, `inviteLink.test.ts` and `MessageText.test.tsx`; end-to-end scenario 126 "invite a friend".
