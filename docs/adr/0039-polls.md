# ADR 0039: Polls

- Status: accepted
- Date: 2026-12-03

## Context

Communities plan things together ("Saturday or Sunday?") and had only reactions
for it. Burak picked polls as the next feature. Messages are sealed with the
community or conversation key (ADR 0030, 0031), so the question and the options
should stay unreadable to the server, as text is.

## Decision

Burak's choices: 1A, 2A, 3A, 4A, 5A.

1. **Words sealed, votes plain (1A).** A poll is a message: its text is the
   question and the options travel inside the same ciphertext (`p` next to `t`),
   so they are searchable like the text. The server keeps on the message only
   `poll`: how many options (2-10), whether several may be picked, when it ends
   and when it was ended early. Votes are rows of "this person picked option
   number n" (`message_poll_votes`, `conversation_message_poll_votes`), like
   reactions: the server counts them, enforces one answer when only one is
   allowed, and tells everyone the new counts. It sees who picked which number,
   never what the number means. Sealing the votes too (counted on each device)
   was not chosen: twice the work, and the server could not stop double votes.
2. **One or several answers, chosen by its author (2A).** Clicking an option
   votes; clicking it again takes the vote back; with one answer, another option
   moves the vote. "Remove vote" takes back all of it.
3. **How long (3A):** 1 hour, 4 hours, 1 day (the default), 3 days, 1 week, or
   until ended. The author, or a moderator or the owner in a community, can end
   it early; then the counts are final, no one votes, and the leading options
   stand out. An ended poll needs no job: the app compares `ends_at` with the
   clock and the server refuses late votes.
4. **Counts for everyone (4A).** Each option shows its share of the voters and
   its count; hovering shows who picked it (the first 20 names), as reactions do.
5. **Everywhere one writes (5A):** channels, voice channel chats, direct and
   group conversations, from a poll button in the composer. Timed-out members
   and blocked conversations cannot vote, as they cannot react.

A poll cannot be edited (its words could change under the votes). Votes share
the reactions' rate limit; the data export lists the user's votes.

## Consequences

- New: `Nosilence.Polls`, the migration `polls`, routes `PUT /…/poll` (vote),
  `POST /…/poll/end`, `GET /…/poll/:option` (who voted) for channel and
  conversation messages, live `poll_changed` / `dm_poll_changed`; on the client
  `communities/polls.ts`, `PollView.tsx`, `PollDialog.tsx` and a small `Dialog`
  in `ui/Modal.tsx`.
- Votes on one poll are taken one at a time (a lock per poll) and the new counts
  are announced while it is held, so live counts arrive in order.
- Found while testing: a poll that arrived live carried no votes yet, so the
  user's first click was not shown at once and a quick second click, built on
  nothing, replaced it. A new poll now starts with zero votes in the app and
  every click is shown at once.
- Previews (replies, pins, search, notifications) show the question.
