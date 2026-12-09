# ADR 0049: Inbox

- Status: accepted
- Date: 2026-12-09

## Context

A mention or a reply in a busy channel is easy to miss: the channel's badge
says something happened, not that it was for you. People want one place
that gathers what was meant for them across every community.

## Decision

Burak's choices: 1A, 2A, 3A, 4A, 5A.

1. **What comes in (1A).** Messages that name you, replies to your messages,
   and @everyone/@here. A channel or community set to "Nothing" brings only
   the ones that name you or answer you; @everyone/@here in a thread counts
   only for its followers. Never your own messages, nor those of people you
   blocked, nor deleted ones. Direct messages stay out: they already have
   their own unread list.
2. **Where (2A).** An "@" button beside Saved in every page header opens a
   panel on the right, like search and Saved; one of the three is open at a
   time.
3. **The count (3A).** The button counts what came since you last opened the
   inbox (`users.inbox_seen_at`, up to 99), live through the user topic
   (`inbox_new`). Opening clears it on every device (`inbox_seen`). An item
   whose channel you have not read past it is shown in bold.
4. **Filters (4A).** All, Mentions, Replies, and "Unread only". A reply that
   also names you counts as a reply.
5. **How far back (5A).** The last 30 days, 25 at a time, "Older" for more.
   A click opens the message in its channel (or thread).

The inbox is a query over messages, memberships, read states and
notification settings, not a table of its own: nothing to keep in step and
nothing to delete when a message goes. `GET /api/inbox`
(`kind`, `unread`, `before`), `GET /api/inbox/count`, `POST /api/inbox/seen`.

## Consequences

- One column on users; the data export includes when the inbox was last
  opened.
- The listing reads the messages of every channel you are in for 30 days;
  indexes on messages by channel and time cover it at our scale. Should it
  grow, a table filled when a message is sent can replace the query behind
  the same API.
- Message text stays encrypted on the device as before (ADR 0032); the
  server only knows who was named or answered, as it already did for
  notifications.
