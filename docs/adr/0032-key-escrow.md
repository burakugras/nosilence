# ADR 0032: The server keeps an escrow of keys

- Status: accepted
- Date: 2026-12-03

## Context

Phase 11c made text messages end-to-end encrypted (ADR 0029-0031). With true end-to-end
encryption, someone who forgets their password loses access to their keys. Their
history came back only when another member of each community or conversation was
online to give them the keys again, and anything with no other member left was lost.

Burak's requirement is that a user who forgets their password still sees their earlier
messages when they sign in again, without waiting for anyone, even if that means
giving up end-to-end encryption for text. Two ways were weighed:

- **(A) An escrow.** Keep the encryption, and also seal every key to a key the server
  holds.
- **(B) Discord's model.** Plain text on the server, encrypted at rest.

Burak chose A. He means to return to true end-to-end encryption for text later, and A
keeps that a small step: turn the escrow off.

## Decision

**The escrow key.** The server has an escrow key pair derived from one 32-byte seed in
its configuration (`ESCROW_SEED`; development and test have fixed ones). The seed gives
an X25519 pair, to open what is sealed to the server, and an Ed25519 pair, to sign what
the server seals. Sealed boxes use the apps' format, implemented in Elixir
(`Nosilence.Escrow`). A test opens a box made by the WebAssembly module, and the apps
open and verify what the server seals.

**Account keys.** Each account's secret keys are also sealed to the escrow
(`account_keys.escrow`, bound to the account). The flow on a device without keys:

- If it just signed in with the password, it opens the vault as before.
- Otherwise (a new device after a password reset, a Google account, a cleared browser),
  it asks the server for its secret keys (`POST /api/me/keys/recover`, rate limited).
- The vault is then sealed again with the current password, and an escrow is added if
  the account had none.

Nothing is asked of the user. The message password for Google accounts, the "previous
password" screen and "Start over" are gone. The vault stays, as the way back to end to
end.

**Message keys.** Each community or conversation key version is also sealed to the
escrow (`key_versions.escrow`, bound to its place and version):

- When a member's app asks for the keys, the server seals every version the member
  lacks to their account key and signs the envelope with the escrow key. This covers
  new members, members with new account keys, and versions sealed to an old key.
- So nobody waits for another member to be online.
- Members' apps still give versions that have no escrow, and seal such versions to the
  escrow once (`POST .../keys/escrow`).

## Consequences

- **Text is encrypted, but not end to end.** Whoever controls the server and the seed
  can open every account's keys and so every message. Voice stays end-to-end encrypted.
  The README and these ADRs say so. Text search stays the blind index (ADR 0030).
- **Database theft.** A stolen database alone opens nothing; the seed is needed too.
  Losing the seed loses only the server's ability to recover keys; the apps keep
  theirs.
- **Returning to end-to-end encryption for text** means:
  - stop accepting escrows and delete them;
  - bring back the user's side of a forgotten password (ADR 0029's screens are in the
    history);
  - let members' apps give keys again (the code is still there).
- `tools/e2e` checks that the server's escrow gives a device the same keys, and that new
  members get their keys from the escrow.
- A forgotten password was checked in Chrome. A user alone in a community writes a
  message, resets the password, and signs in on a new device: the message shows within
  about 2.4 seconds, and nothing is asked.
