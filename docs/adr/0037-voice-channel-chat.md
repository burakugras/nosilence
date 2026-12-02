# ADR 0037: A voice channel's chat

- Status: accepted
- Date: 2026-12-02

## Context

Messages lived only in text channels (ADR 0006); the server refused them for voice
channels. Burak expected a voice channel to have its own chat, as in other voice
apps, for links and notes during a call. Considered: (A) every voice channel holds
messages like a text channel; (B) the owner links a text channel to a voice
channel; (C) a call-only chat over LiveKit's data channel, not stored.

## Decision

Burak's choices: A, then 1A, 2A, 3A, 4A.

1. **Who reads and writes: every member who can see the channel,** as in a text
   channel. Latecomers see the history; it is searchable. Not only the people in
   the call: someone who left could no longer read what they wrote.
2. **Opening it: a chat button on the voice channel's line.** Clicking the line
   still joins the call; the button opens the chat in the middle, joined or not.
   Joining does not take the open text channel away.
3. **Unread and notifications: as a text channel.** The chat button carries the
   unread or mention count, the line has the notification bell (on hover), and
   desktop notifications and the bell's list say "General chat" for it.
4. **Timed out (ADR 0034): reads, does not write,** as in a text channel.

A voice channel's chat *is* a channel's messages: the same table, keys (ADR 0030,
per community, so nothing changes for encryption), pins, reactions, search, read
positions and typing. The server simply stops telling the two kinds apart for
messages; the app names the place `#general` or `General chat` by its kind, which
notifications and search results now carry (`channel_kind`, `channel.kind`).

## Consequences

- Deleting a voice channel deletes its chat, as for a text channel; the
  confirmation says "and all its messages" for both kinds.
- A community's unread total and the rail badge count voice channels' chats too.
- Found while testing (and the likely cause of the earlier "first of two quick
  messages lost" flake): a live message that arrived while a channel's latest page
  was on its way (opening the channel, or after a reconnect) was lost, because the
  page had been read before it was stored and replaced what was on screen. Such
  messages are now kept aside during the load and added to the page.
- The voice channel's line is busier: the "2/8" or "Connected", a bell on hover
  and the chat button. In a collapsed category, a voice channel with unread chat
  or with its chat open stays visible.
