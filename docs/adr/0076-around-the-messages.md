# ADR 0076: Around the messages

- Status: accepted
- Date: 2026-12-12

## Context

The third polish tour looked at the places around the message list: the
inbox, pins, replies, threads and the message toolbar. It found four rough
edges:

- One-line previews showed a mention as it was typed: "@e2e_a_mx3uf7yr_7 are
  you bringing the map?". The message itself shows "@E2E A" (ADR 0068). The
  previews are the inbox, the pinned bar and list, a reply's quote, search,
  saved messages, forwarding and notifications.
- The reply bar said "Replying to Cem" but not what Cem wrote.
- Starting a thread left the cursor on the button. Typing went nowhere. The
  thread also marked its own first message "New" and offered "1 new
  message", although the user had just read it in the channel.
- After a click on a message's toolbar (Pin, for example), the toolbar
  stayed while the pointer moved to another message, which showed its own.
  Two toolbars were on screen.

Burak chose this package ("A") over the entry pages ("B").

## Decision

- **Names in previews.** A small registry (`communities/names.ts`) keeps the
  display names the app has already loaded, by username: community members,
  friends and the signed-in user. `plainText`, which every preview uses,
  writes a known "@username" as "@Display name". It uses the same rule as a
  message's highlight: after a space or at the start, the whole username.
  Code stays as written. An unknown username stays as it is. No server change
  is needed, and the mentioned person in the inbox is almost always the user.
- **The reply bar quotes the message** after the name, in one line that ends
  in "…" when it is long. A sticker, voice message or file says so.
- **A thread takes the cursor** when it opens, unless it opened to show one
  of its messages (from search or the inbox).
- **A thread's first message is never new.** Only its replies count.
- **One toolbar.** A message shows its toolbar when pointed at, or when
  something in it has keyboard focus (`:has(:focus-visible)`). Plain focus
  after a click no longer counts. The grouped time and the pin mark follow
  the same rule (ADR 0073).

## Consequences

- A preview can show an old name if someone renamed after the list loaded.
  The next load updates it.
- Search highlights the shown text. A search for "@username" still finds the
  message but does not highlight the name.
- e2e `55-message-surroundings` checks the inbox name, the reply quote, a
  single toolbar after a click, and a new thread's cursor and missing "New"
  line.
