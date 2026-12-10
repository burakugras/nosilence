# ADR 0043: Saved and forwarded messages

- Status: accepted
- Date: 2026-12-03

## Context

Two things chat apps let people do with a message they did not write: keep
it to come back to (a bookmark), and pass it on to another channel or
conversation. Both meet our encryption (ADR 0030, 0031): the server cannot
read a message, a file belongs to one message (ADR 0027), and each place has
its own keys.

## Decision

Burak's choices: 1A, 2A, 3A, 4A, 5A, 6A.

1. **Saved messages are kept on the server, for the account (1A)**, so every
   device shows them (`saved_messages`: the user and one channel or
   conversation message; `PUT /api/saved`, `GET /api/saved`,
   `GET /api/saved/ids`). The server learns which messages a user saved,
   like their read positions and reactions, never what they say. At most 500.
   Other devices follow through `saved_changed` on the user's topic. They are
   in the data export.
2. **A bookmark only names the message (2A):** it goes when the message is
   deleted (the database removes it), and is left out of the list while the
   user cannot read the message (they left the community, or the channel is
   hidden from them). Saving needs the user to read it; letting go does not.
3. **A Saved button in every page's header (3A)** opens them in the members
   column's place, like search results (a search closes them): newest saved
   first, each with its place, its writer and its start; a click opens it
   where it is; each can be let go there. "Save" in a message's actions
   becomes "Saved".
4. **Forward to up to five places, with an optional note (4A):** a dialog
   lists the user's channels (text and voice chats) and conversations, with a
   search. Each place gets its own copy, sealed with its key; the note follows
   as its own message. A place that refuses (no permission, a timeout) is
   named and stays picked to try again; the others are sent.
5. **A copy says "Forwarded" and where it came from (5A):** the channel and
   community ("#general · Board Games"), or only "a direct message" / "a group
   conversation", and when it was written, sealed inside the copy (the server
   does not know a message is a copy). The writer's name is not carried: they
   wrote for the first place. Readers who are in that community or
   conversation can open the original from the copy (an app page only). A copy
   of a copy keeps the first origin.
6. **Text, files, GIFs and link cards go (6A);** polls, reactions and thread
   replies do not (a poll has no Forward). Files and a card's picture are
   opened by the forwarder's app and stored again as new encrypted files,
   counted for the forwarder. A copy mentions no one.
7. **A saved message is marked where it is** (added later): a small "Saved"
   tag with a filled bookmark beside its time (a filled bookmark alone in
   the gutter of a grouped message), and its Save tool stays lit while it is
   saved. Only the one who saved it sees the mark.

## Consequences

- No community setting can stop forwarding: anyone who can read a message can
  copy it, so such a setting would only promise what encryption cannot keep.
- A copy does not change when the original is edited or deleted.
- Forwarding many large files costs the forwarder's storage, once per place.
- The saved list opens each message with its place's keys; a message whose
  key has not reached this device shows as such.
