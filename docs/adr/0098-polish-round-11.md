# ADR 0098: Eleventh polish round: the less visited screens

- Status: accepted
- Date: 2026-12-14

## Context

This round went through the screens the last rounds had not looked at, in
both themes:

- signing in, signing up and resetting a password;
- create or join;
- Friends;
- the inbox, saved messages and search;
- threads, pinned messages and events;
- the user's settings.

Most were in order. Four things were not:

1. In a community where nothing had been sealed yet, a search for a word
   showed "Search failed" and the server's raw reason, "invalid q". The
   community search sent the query even when it had no key to fingerprint
   the words with. The conversation search already returned no results in
   that case.
2. With no threads, the Threads popover showed a plain line, while Pinned
   messages next to it shows the app's empty state.
3. When the browser blocks notifications, settings showed a muted line, and
   below it "Notify me of new messages" was still ticked.
4. On Friends, the "⋯" button beside Message was a faint mark that was hard
   to see.

Burak chose all four.

## Decision

1. **Search with no key finds nothing, without asking the server.** If a
   query has words but none can be fingerprinted, the community source
   returns no results, as the conversation source does. A refused query
   (422) shows "Could not search." instead of the server's field name.
2. **Threads use the small empty state**, like Pinned messages.
3. **Blocked notifications get a warning banner**: "Your browser blocks
   notifications from Nosilence", with how to allow them below. While they
   are blocked, "Notify me" shows off and cannot be changed, and so does
   "Show the message text". The setting is kept, and comes back once the
   browser allows notifications.
4. **The friend's "⋯" is a quiet round button** on the hover background,
   accented when pointed at or open.

## Consequences

- A community that has never had a message cannot be searched by words
  until something is sealed in it. That is correct, because there is
  nothing to find.
- The desktop app never shows the banner. It shows its own notifications
  and does not ask the browser.
