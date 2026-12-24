# ADR 0030: End-to-end encrypted channel messages

- Status: accepted
- Date: 2026-12-01

## Context

Phase 11c, part E2. Account keys and the vault exist (ADR 0029). Community text
channels must now be readable only by members, while keeping what Burak asked for:
"like Discord", with history on every device and for new members, and search that
keeps working. Search was the one open choice: (A) a blind index the server matches
without knowing the words, (B) search on the device after downloading and decrypting
history, or (C) no search in channels until later. Burak chose A.

## Decision

**One key per community, in versions.** A version is 32 random bytes made by a
member's app. Every member sees every channel, so one key serves them all; per-channel
keys can come with per-channel permissions. From a version the app derives, with
HKDF-SHA256, an AES-256-GCM key for messages and an HMAC-SHA256 key for the search
index.

**Envelopes.** The app seals each version to every member's account key (X25519,
an ephemeral key per box, HKDF-SHA256, AES-256-GCM; `client/mls/src/seal.rs`) and
signs the envelope with its Ed25519 key. The envelope is bound to its community,
version and recipient. The server keeps the envelopes (`community_keys`,
`community_key_envelopes`) and hands each member theirs (`GET
/api/communities/:id/keys`); an envelope without a member's valid signature is
ignored, so the server cannot slip in a key of its own.

**Who makes keys.** The first message in a community makes version 1. A new member is
*pending*; any member's app that loads the keys (on page load, on `member_joined` or
`keys_needed`) seals the versions it holds to them (`POST .../keys/share`), so new
members read the history once a member is online. A member who started over with new
account keys is pending again. When someone leaves, is removed or deletes their
account, the community is marked; the next message makes the next version for those
still there (`POST .../keys`), so they never get it. Two apps making the same version
at once: the second gets 409 and uses the first's. The server only accepts a message
sealed with the current version (409 otherwise; the app reloads the keys and sends
again).

**Messages.** The text and the files' descriptions (names, types, sizes and their keys,
ADR 0027) travel inside the ciphertext, bound to the channel. The server stores the
ciphertext, the key version, the mentions (it must notify, ADR 0017), the reply target,
the file ids and reactions in the clear. The apps open messages at the edge (the
channel's API, live events, pinned messages, reply previews, the bell's list, desktop
notifications), so screens still work with plain messages. A message whose key has not
reached the user shows as locked, and opens when the key arrives.

**Search: a blind index (A).** For each message the app sends keyed fingerprints of the
starts of its words (Turkish letters folded, up to 12 letters, at most 600; 8 bytes of
HMAC each). A search sends the fingerprints of its words for each key version the user
holds, with the filters (`from:@`, `in:#`) as before; the server matches them against
the index and never sees a word. The app opens the results and checks them against the
text (a fingerprint covers only a word's first 12 letters).

## Consequences

- The server cannot read channel messages, their files' names or keys. It still sees
  who wrote when, in which channel, who is mentioned, reactions, and which messages
  share a word start (the same fingerprint). Fingerprints differ between communities
  and key versions.
- What protects the keys is each member's password (ADR 0029).
- Messages from before this change are gone (development data was reset; channels no
  longer accept plain text). Conversations stay plain until E3; their search too.
- `tools/e2e` sends through the composer and checks that the server holds no text,
  that a new member reads the history, and that a removal changes the key.

## Amendment (2026-12-03)

Since ADR 0032 the server keeps an escrow of account and message keys, so a forgotten
password loses nothing and new members never wait: text is encrypted, but not end to
end.

> Amended by [ADR 0123](0123-webhooks.md) (2026-12-24): a webhook's posts are stored as sent, not sealed, and say so.
