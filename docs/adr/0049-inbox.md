# ADR 0049: Inbox

- Status: accepted
- Date: 2026-12-09

## Context

A mention or a reply in a busy channel is easy to miss: the channel's badge
says something happened, not that it was for you. People want one place
that gathers what was meant for them across every community.

## Decision

Burak's choices: 1A, 2A, 3A, 4A, 5A; group chats added after trying it (A).

1. **What comes in (1A).** Messages that name you, replies to your messages,
   and @everyone/@here. A channel or community set to "Nothing" brings only
   the ones that name you or answer you; @everyone/@here in a thread counts
   only for its followers. Never your own messages, nor those of people you
   blocked, nor deleted ones.
   **Group chats** too (Burak, 2026-12-09, after naming someone in a group
   and finding nothing): mentions and replies there come in, shown as
   "<group> · Group chat". A "Group chats" switch in the panel turns them
   off for the list, the count and the live badge
   (`users.inbox_group_chats`, on by default; `PUT /api/inbox/settings`,
   other devices follow through `inbox_changed`). One-to-one chats stay
   out: every message there is already meant for you, and they have their
   own unread list.
2. **Where (2A).** An "@" button beside Saved in every page header opens a
   panel on the right, like search and Saved; one of the three is open at a
   time.
3. **The count (3A).** The button counts what came since you last opened the
   inbox (`users.inbox_seen_at`, up to 99), live through the user topic
   (`inbox_new`, from the gateway for channels and from sending for group
   chats). Opening clears it on every device (`inbox_seen`). An item whose
   channel or chat you have not read past it is shown in bold.
4. **Filters (4A).** All, Mentions, Replies, and "Unread only". A reply that
   also names you counts as a reply.
5. **How far back (5A).** The last 30 days, 25 at a time, "Older" for more.
   A click opens the message in its channel (or thread).

The inbox is a query over messages, memberships, read states and
notification settings, not a table of its own: nothing to keep in step and
nothing to delete when a message goes. Channel and group chat items come
from two queries merged by time; the `before` cursor is a message id from
either. `GET /api/inbox`
(`kind`, `unread`, `before`), `GET /api/inbox/count`, `POST /api/inbox/seen`.

## Consequences

- Two columns on users; the data export includes when the inbox was last
  opened and whether group chats come in.
- The listing reads the messages of every channel you are in for 30 days;
  indexes on messages by channel and time cover it at our scale. Should it
  grow, a table filled when a message is sent can replace the query behind
  the same API.
- Message text stays encrypted on the device as before (ADR 0032); the
  server only knows who was named or answered, as it already did for
  notifications.
