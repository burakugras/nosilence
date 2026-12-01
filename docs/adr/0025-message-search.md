# ADR 0025: Message search

- Status: accepted
- Date: 2026-11-29

## Context

Burak asked for message search. Text is not end-to-end encrypted yet (ADR 0007: voice
is; text is planned), so the server can read messages today but will not once text is
encrypted. Two choices: where search runs, and what it covers.

## Decision

**Where (3C).** On the server for now, behind one interface the screens use
(`search/sources.ts`: a source gives pages of results). When text becomes end-to-end
encrypted, a source that searches the device's own decrypted copies (an index in
IndexedDB, built as messages are read) replaces it, the server's search column and
index are dropped, and the screens do not change.

**What (3B).** In a community: every text channel the user can see. At home: all the
user's conversations, separately. Newest first, 25 at a time. `from:@username` keeps
one author; in a community `in:#channel` keeps one channel (alone, it lists that
channel's newest messages). People the user blocked are left out (ADR 0019).

**How words match.** Each word of the query matches the start of a word in a message,
with Turkish letters folded on both sides (ı, İ and I to i; ş to s; ğ to g; ç to c; ö
to o; ü to u; â, î, û): `kisi` finds "kişiler", `gel` finds "geliyorum" and "gelmek",
`istanbul` finds "İstanbul'da". PostgreSQL's Turkish stemmer was measured and not used:
it stems the query and the text differently (`kişi` becomes "kiş", "kişiler" becomes
"kişi", so they miss each other) and "geliyorum" and "gelmek" share no stem. Prefixes
do not catch changed stems either ("kitap" and "kitabı"); `kita` finds both.

**Storage.** A `search` tsvector on messages and conversation messages ('simple'
configuration over the folded text), kept by a database trigger on every insert and
edit, with a GIN index; end-to-end encrypted messages (any `encryption` other than
"none") get none. Deleting a message deletes it too. The queried words are never
logged: `q` is a filtered request parameter and the queries run with `log: false`.
A user may search 20 times in 10 seconds.

**Screens.** A search field at the right end of the page header (communities,
conversations, the friends page): Enter searches, Escape closes. Results take the
members column's place (a floating panel in narrow windows): the place (#channel or
"With Ayşe"), the author, the time and the text with the found words marked. A click
opens the message in its channel or conversation, loading older pages until it is
there (up to 1000 messages back), and lights it up. (Since ADR 0033 a message of any
age opens with its surroundings in one request.)

## Consequences

- `Nosilence.Search`, `SearchController`; `GET /communities/:id/search` and
  `GET /conversations/search` (`q`, `before`).
- Client: `api/search.ts`, `search/` (store, sources, words, field, panel); TextChannel
  opens at `?m=<message>`.
- Results older than 1000 messages in their channel are shown in the panel but cannot
  be opened in place yet (Deferred in the roadmap; done by ADR 0033).


## Amendment (2026-12-01)

Channel messages are end-to-end encrypted (ADR 0030). Burak chose a blind index over
searching on the device: the apps send keyed fingerprints of word starts, and the
server matches them without seeing words. Conversations keep this ADR's search until
they are encrypted too.

Since ADR 0031 conversations use the blind index too, and the server's word index
(the `search` columns and their trigger) is gone: the server reads no message text.
