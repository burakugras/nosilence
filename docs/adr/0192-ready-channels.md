# 0192: Channels made ready before they are opened

Date: 2026-12-30

## Context

Going back to a channel shows it at once (ADR 0080), but a first visit asked the
server only after the click, then opened the messages: 66 to 141 ms on the
developer's computer, about 200 ms with a 60 ms way to the server. Moving
through a community felt slow.

Loading ahead puts more decrypted messages in memory. So the round also asked
what happens to what is kept there, and found three gaps that were there before:

- A session ended from another device (or run out) only stopped the live
  connection. The app stayed open, with its messages and keys in memory.
- After being removed from a community, its messages stayed in memory.
- Deleting the account left the keys and the kept screens in memory until the
  page was closed.

## Options

1. **Ask ahead, keep in memory.** The first visit is as fast as the next ones; a
   few more small requests.
2. **Send the latest messages with the community.** One request, but the server
   does the work for every channel at every visit, needed or not.
3. **Keep messages on disk.** Fast after a restart too, but decrypted messages,
   or their keys beside them, would lie on the device.

## Decision

Option 1 (`communities/readyChannels.ts`).

- **In quiet moments**: one second after a community is there and its live
  connection stands, up to six channels, one after another: those that mention
  the user, those with something new, then as listed. Muted channels only when
  the user is mentioned. Not while the window is hidden.
- **When about to be opened**: the mouse rests on a channel's link for 60 ms, or
  it is pressed or reached with the keyboard.

What must stay true, here and for anything else loaded ahead:

- **No new right.** It is the request the channel itself makes; the server
  checks who may read, every time.
- **Nobody is told.** Being asked for is not being read: unread counts and the
  reading place stay. No picture, file or link is fetched.
- **Memory only**, never disk; the latest 50 messages of a channel, 60 screens in
  all. Which channels were visited is not written down either, so the order does
  not use it.
- **What goes, goes.** A message deleted or edited while its channel is closed is
  deleted or edited in memory. An answer that was on its way during a change, a
  sign-out or a removal is not kept.

And the three gaps are closed:

- When the server says the session is over, the app does what signing out does:
  forgets keys, kept screens and drafts, and loads the sign-in page afresh.
  Deleting the account does the same.
- The server tells the user's own connection when they are no longer in a
  community (`community_left`), whichever page is open; everything kept of it is
  forgotten. The same for a group that is gone from the list.

## Consequences

- A first visit takes 26 to 36 ms, as long as going back, also with a 60 ms way to
  the server. On a processor six times slower it went from about 640 to about 380
  ms: what is left is drawing the page. The first click right after the app
  starts is still slower there.
- Entering a community costs up to six more small requests, one at a time.
- Drafts not sent are gone when a session is ended from elsewhere, as after
  signing out.
- Someone who changed their app can still keep what they could read. This is
  about what the app itself leaves behind.
