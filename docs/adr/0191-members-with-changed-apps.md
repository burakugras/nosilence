# 0191: A member with a changed app

Date: 2026-12-30

## Context

A round of asking what a member could do to the others with an app of their own
making. The server cannot look inside sealed messages, so what nobody checked
there reached every member's screen. It found:

- **One message could close a channel for everyone.** A sealed text that was no
  text, or files that were no list, made drawing the channel fail for every
  member, at every visit, until someone deleted a message they could not see.
- A text of 12,000 asterisks overflowed the reader of formatting, and an address
  followed by tens of thousands of brackets held the page for seven seconds.
- **A member could take another's key.** Whoever held a key version could replace
  another member's envelope with nonsense, and the maker of a version could give
  some members a wrong one. The server saw an envelope there and never gave them
  a good one: that history was lost to them.
- Any member could make key versions without end. An escrow of zeros was a server
  error (500).
- Nothing limited what a live connection sent. Going idle and back a thousand
  times was told to everyone in the community a thousand times.
- Smaller: a file's name could be turned around ("photo[RLO]gnp.exe" reads as
  "photoexe.png"); a link's card could lead somewhere the message did not name;
  a file of any type became a local link of that type, so a web page or an SVG
  opened from it would have been a page of the app.

Tried and sound: nonsense in everything the app keeps in the browser, and the
checks on messages inside a call (whiteboard, drawing, watching together, sounds).

## Decision

**What is inside is read field by field** (`keys/inside.ts`), in the one place
where sealed content is opened: messages, replies, notices, emoji, stickers,
sounds, the word filter. What is not as it should be is left out and the rest is
shown; without a text there is no message, and it shows as one that cannot be
opened. A text ends at 22,000 characters (2,000 with every emoji written out).
Names lose the characters that change direction. A card needs its link in the
text. Marks inside marks are read ten deep, and an address is trimmed in one pass.
Only pictures, video and sound the app shows itself keep their type.

**Keys come from the escrow only.** A member's app makes a version and seals it
to the escrow (ADR 0032); the server gives it to every member, the maker too, when
their app asks. Members no longer seal it to one another. The server has been able
to open every version since ADR 0032, so this gives it nothing new. A version
is made only when one is due. For versions from before the escrow, members' apps
still give them, but never over one that a member can open.

**A live connection has a pace** (`Gateway.Pace`, configuration): 600 messages at
once, then 30 a second; over it the connection is closed, and a message has at most
512 KB. Changes of presence: 10 at once, then one a second, and what waits is
only the latest. Becoming invisible never waits. A change that changes nothing is
not sent.

Alternatives:

- _Members report an envelope they cannot open, and the server replaces it._
  Keeps an exchange between members that brings nothing any more, and one more way
  to ask for things.
- _Catch the failure around each message row._ Also hides our own mistakes, and
  every other place that opens sealed content would need the same.
- _Refuse messages over the pace and keep the connection._ An app would wait for
  answers that never come; ours never gets near the limit.

## Consequences

- A new field inside a message has to be added to `readInside`, or it is dropped.
- Apps up to 0.1.54 still send envelopes with a new version; they are not used.
- SVG and HEIC files show as files to download, not as pictures.
- The first time each member opens a place after a new key, the server seals it
  for them.
- A message with nonsense inside says that it waits for the key: the app does not
  tell the two apart.
- The E2E scenario `broken content` sends such messages and floods a connection.
