# ADR 0031: End-to-end encrypted conversations

- Status: accepted
- Date: 2026-12-02

## Context

Phase 11c, part E3. Community channels are end-to-end encrypted (ADR 0030); direct and
group conversations (ADR 0015) were still plain text, with a notice saying so. One
choice was open: whether someone added to a group reads what was said before they
joined (A, like Discord and like communities here) or only what follows (B, like
WhatsApp). Burak chose A.

## Decision

**The same keys, one more kind of place.** Message keys belong to a *place*: a
community or a conversation. Both use the same tables (`key_versions`, with either a
community or a conversation, and `key_envelopes`; the communities' keys moved over
unchanged), the same server module (`Nosilence.GroupKeys`) and the same app code
(`keys/groupKeys.ts`, `keys/sealedMessages.ts`). Envelopes name their kind of place
(`nosilence conversation key v1|...`), so a conversation's envelope opens nothing
elsewhere; messages are bound to their conversation.

**Members and events.** A conversation's members are its members: two in a direct
conversation, up to ten in a group. Someone added to a group is pending until a
member's app gives them every version (A); someone who leaves or is removed, or deletes
their account, makes the next message use a new version. Key events go to each
member's own topic (`conversation_key_changed`, `conversation_keys_needed`, ...); the
app listens to them on every page (`keys/conversationKeys.ts`), so a new member does
not wait for someone to open the conversation.

**Messages and search.** Conversation messages are sealed exactly like channel
messages (text and files' descriptions inside, mentions, reply target, file ids and
reactions outside). Search across conversations sends, for each conversation, the
fingerprints of the searched words for each key version the user holds; the server
matches them against the blind index and never sees a word.

**No plain text left (E4).** With conversations encrypted, the server no longer reads
any message: its word index (`search` columns, their trigger and functions, ADR 0025)
is dropped, plain messages (development data) are deleted, and both message tables
accept only sealed messages (database constraints). The migration cannot be reversed.

## Consequences

- The "not end-to-end encrypted" notice is gone.
- Phase 11c's E4 is part of this change; E5 (recovery from another device, verifying
  people) remains.
- The server still sees who writes to whom and when, mentions and reactions, and which
  messages of a conversation share a word start.
- `tools/e2e` checks that a direct message and a group hold only ciphertext, that
  someone added reads the history, that a removal changes the key, and that search
  across conversations finds a message; netlab checks the notice is gone.

## Amendment (2026-12-03)

Since ADR 0032 the server keeps an escrow of account and message keys, so a forgotten
password loses nothing and new members never wait: text is encrypted, but not end to
end.
