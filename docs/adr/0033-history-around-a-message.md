# ADR 0033: Opening an old message with its surroundings

- Status: accepted
- Date: 2026-12-01

## Context

A message can be opened from a reply's quote, a pinned message or a search result.
Until now the app loaded older pages, one after another, until the message was in the
list: up to five pages (250 messages) for quotes and pins, twenty (1000 messages) for
search results (ADR 0025). Older messages could not be opened, and a search result a
few hundred messages back took many requests.

## Decision

Burak chose to load the history around the message, as Discord does.

**Server.** The history of a channel or a conversation takes one of three cursors:
`before` (older, as before), `after` (newer) or `around` (half a page before the
message, the message, and half a page after it). A page says `has_more` (older ones
remain) and `has_newer` (newer ones remain: it does not reach the present).
`Messaging.history/4` serves both channels and conversations.

**App.** A message already in the list is scrolled to and lit up. Any other one opens
with its surroundings in one request, in place of what was shown. While an older part
of the history is shown:

- "Load newer messages" at the end of the list loads the next page forwards.
- "Jump to present" brings the latest page back; it says "New messages" when someone
  wrote meanwhile. New messages are not added to the older part, which would leave a
  gap.
- A reconnect does not replace the older part with the latest page.
- Sending a message brings the present back.

## Consequences

- `GET /channels/:id/messages` and `GET /conversations/:id/messages` take `after` and
  `around`; responses carry `has_newer`.
- Client: `PageCursor` and `cursorQuery` in `api/messages.ts`; `History.hasNewer`;
  `TextChannel` gets `jumpTo`, `jumpToPresent` and `loadNewer`, and loses the page
  limits.
- Messages of any age open in place; the Deferred row from ADR 0025 is done.
- The end-to-end check `15-history` covers a pin and a search result more than a page
  back.
