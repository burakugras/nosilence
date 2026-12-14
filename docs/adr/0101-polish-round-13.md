# ADR 0101: Thirteenth polish round: first steps and a lost connection

- Status: accepted
- Date: 2026-12-15

## Context

This round looked at three things in both themes:

- a brand-new account (Catch up, Friends, New group, Create or join);
- direct and group messages;
- the connection lost and back.

Four things stood out:

1. Nothing said the connection was gone. People still looked online.
   Sending showed "Cannot reach the server. Is it running?", which was
   written for developers, and the error stayed after the connection came
   back.
2. A new account was greeted with "Welcome back". "You are all caught up."
   appeared twice, and the Activity card said "None of your friends is
   around right now" to someone with no friends.
3. New group, with fewer than two friends, was a plain line. Its "Friends"
   link was empty: the words fell outside it. The same was true of the
   community link in an ownership offer on Home. Both translations used a
   `<link>` tag, which is an empty HTML element, so the translation parser
   gave it no content.
4. On opening a conversation, "1 new message ↓" showed for a few seconds
   even though the new message was already on screen.

Burak chose all four.

## Decision

1. **A connection notice** (`gateway/connection.ts`, `ConnectionNotice`):
   - The state comes from two signals: the browser's online flag, and the
     live socket, but only once the socket has been up.
   - A drop shorter than 1.5 s shows nothing, since the socket retries
     within a second.
   - A calm pill sits over the page, so nothing moves:
     "You are offline. Waiting for the connection…" (red dot) or
     "Reconnecting…" (amber dot). It goes at once when the connection is
     back.
   - A failed request now says "Could not connect. Check your connection
     and try again." The key was renamed to `couldNotConnect`.
   - The composer clears that error when the connection returns, and the
     text stays in the box.
   - The pill sits inside the main panel, just under its header. Placing
     it there showed an empty 22 px band above every channel's header: the
     ownership notices above a channel kept a reserved message slot. That
     slot is now kept only in the settings hand-over.
2. **A new account is welcomed:**
   - A new account has no community, no friend and no conversation. It
     sees "Welcome, {name}" and "Here is where to start.", followed by the
     three starting cards, without the "caught up" empty state.
   - With no friends, Activity says "Add friends to see what they are up
     to."
3. **New group:**
   - With fewer than two friends, it shows the app's empty state.
   - Translations use `<go>` instead of `<link>` for in-app links, so the
     words land inside the link. The Friends link now goes to `/friends`
     (it went to `/`).
4. **The "new messages" button** shows only while some unseen message is
   out of sight. The ones on screen at opening keep their brief tint.

## Consequences

- New e2e scenario `63-offline`: offline, the notice shows; a send fails
  with the plain error and keeps the text; back online, both go and the
  message sends.
- Unit tests cover the notice's grace, its two states and "back", the new
  account's welcome, the New group empty state and link, and the
  ownership offer link.
- A channel's header now starts at the top of the panel, like every
  other page.
- People in the members list still show as online while the connection
  is gone. The notice says the view may be stale.
