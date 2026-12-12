# ADR 0080: Screens kept in memory

- Status: accepted
- Date: 2026-12-13

## Context

Burak noticed that switching between Home and a community showed a skeleton
every time, as if nothing had been seen before. It was so: each screen loaded
its data when it opened and dropped it when it closed. Going back to Catch up,
a community's channel list and members, or a channel's messages always waited
for the server.

Options considered:

- A small memory cache of our own: show what was there last time at once,
  load again behind it (stale-while-revalidate).
- TanStack Query: a mature library for this, but a new dependency and a
  rewrite of every data call, next to our own live updates.
- Keeping closed screens mounted but hidden: fast, but hidden screens keep
  running and holding memory, and focus order gets harder.

Burak chose the first.

## Decision

- `data/memoryCache.ts` keeps the last value per key, in memory only, at most
  60 keys (the least recently used goes first). Signing out forgets all of
  it. Nothing goes to disk: messages in it are decrypted.
- Catch up keeps its places, events, friends and previews.
- A community keeps its channels, members, unread and mention counts; its live
  connection keeps who was online. Going back shows them at once; the
  community and the members load again and replace them.
- A channel keeps its latest 50 messages and the read position saved when it
  closed. Going back shows them and scrolls as it did the first time. When the
  latest page arrives it is merged as after a reconnect (deleted messages go,
  edits show), and messages others wrote meanwhile are marked new. A channel
  opened to show one message (a search result, a pin) does not use it.
- A first visit still shows the skeleton.

## Consequences

- Going back can show something a moment old. The live connection and the
  fresh load correct it within a moment.
- A unit test in `CommunityView.test.tsx` renders a community, closes it and
  opens it again: the channels and messages are there before any answer.
- e2e `59-memory-cache`: Home and a channel are opened once; going back to
  each shows no skeleton, and a message sent meanwhile arrives. It fails
  without the cache.
