# ADR 0040: Threads

- Status: accepted
- Date: 2026-12-03

## Context

In a busy channel one topic (planning a game night, a bug being chased)
drowns everything else. Replies (ADR 0021) quote the original but still land in
the channel's flow. Burak picked threads as the next feature: a side
conversation that hangs from one message.

## Decision

Burak's choices: 1A, 2A, 3A, 4A, 5A, 6A.

1. **A thread is a small channel hanging from a message (1A).** Its replies are
   ordinary channel messages with `thread_id` set to the message they hang from
   (`messages.thread_id`). So encryption (sealed with the channel's community
   key, ADR 0030), reactions, polls, files, edits, mentions and replies inside
   the thread work as anywhere else, with no second copy of any of it. The
   channel's own flow, its read position and its unread count leave threads'
   replies out; the first message shows "3 replies · Last reply 5 min ago". A
   thread hangs only from a message of the channel's own flow (no threads in
   threads), and a reply inside one answers a message of the same thread.
2. **A side panel (2A).** The thread opens to the right of the channel, which
   stays in view; narrow windows show it over the channel. It is the same
   message list as a channel (`TextChannel`) with a thread's message functions
   (`threadApi`): its first message on top, then its replies, and a composer of
   its own. No pins, no typing indicator.
3. **Following (3A).** The first message's author, everyone who writes in the
   thread and everyone named in it follow it (`thread_follows`, with a read
   position per thread). Followers get its unread count (on the first message,
   and how many followed threads have unread replies on the header's Threads
   button) and its notifications at their channel level; others see only the
   reply count. "Following"/"Follow" in the panel stops or starts it; writing
   in it follows it again, while being named does not undo a stop. In a thread,
   @everyone and @here reach only its followers. Named people count it as a
   mention until they read it in the thread.
4. **Threads never close (4A).** No archiving; it can come later.
5. **Community channels and voice channels' chats only (5A).** Conversations
   are small already.
6. **No name (6A).** The title is the first line of the first message, without
   formatting, shortened to 80 characters. It is sealed, so only the apps
   know it.

Also decided here:

- **Search** finds replies in threads; a result opens its thread with the
  reply lit (`?m=<id>&t=<thread>`), as do notifications.
- **Pins** are for the channel's own messages only.
- **Deleting the first message** of a thread others replied in empties it
  instead (`deleted_at`): its content, author, files, reactions and votes go,
  its place and the thread stay ("This message was deleted. Its thread
  stays."). When its last reply goes, it goes too. The same holds when an
  account is deleted with its messages and for a ban that deletes recent
  messages: no one loses their replies because someone else's message went.
- **The Threads list** in the header shows the channel's 50 threads with the
  latest replies, with counts and unread ones.

## Consequences

- One migration: `messages.thread_id` (with an index on `thread_id, seq`),
  `messages.deleted_at` and `thread_follows`.
- Unread counts and mention counts gained a thread branch; the server decides
  which thread replies notify, the apps follow its choice.
- The apps update a first message's count live from the replies they see, so
  the count is right without reloading; the Threads button reloads its list a
  moment after a change.
- A thread with more than one page of replies shows its first message once its
  oldest replies are loaded.
