# ADR 0050: Call identity keys

- Status: accepted (part 1 of 2: keys, pairing and signed calls; verifying people follows)
- Date: 2026-12-09

## Context

Calls are end-to-end encrypted with MLS (ADR 0007), but every device makes
fresh keys for each call and nothing ties them to a person: the MLS identity
is the account id, which the server vouches for. A server that wanted to, or
someone who took it over, could add a participant claiming to be anyone, and
members would hand it the call key. The account keys (ADR 0029) cannot help:
since ADR 0032 the server holds an escrow of them. With text end-to-end
encryption dropped for good (Burak, 2026-12-09), calls are where "nobody but
the people in it" still holds, so this is where proving who is who matters.

## Decision

Burak's choices: 1A, 2A, 3A, 4A, 5A, 6A. This record covers part 1 (6A: keys
and signed calls first, the screens for verifying people second).

1. **One identity key per account, never in the escrow.** An Ed25519 key made
   on the first device. The server stores only its public half
   (`identity_keys`, `GET`/`POST /api/me/identity`). The secret is kept on the
   device and in the password vault, whose format 2 holds the account secret
   and then the identity secret; the vault is sealed with a key derived from
   the password, which the server never sees. A device that signs in with the
   password gets it on the way, with no step.
2. **Devices vouch for each other (1A).** A device that cannot open the vault
   (Google sign-in, a reset password, a copy removed) is *unconfirmed*: it
   still joins calls, but without a proof. In Settings → Call identity it asks
   to be confirmed; the user's confirmed devices see "Confirm a new device".
   Pairing: the new device sends a commitment to an ephemeral X25519 key, the
   existing device answers with its key, the new device reveals its key, and
   both show seven emoji (42 bits) from their shared secret. When the user
   says they match, the existing device sends the identity secret encrypted
   with that secret. The server relays the messages (`POST /api/me/pairing`,
   `pairing` on the user topic) and cannot read them; the commitment comes
   first, so a party in the middle cannot search for keys with the same
   emoji. The emoji are from Unicode 11 or earlier, with names to read aloud.
3. **Starting over.** A user who lost their devices makes a new identity
   (`replace`); their other devices hear `identity_changed` and become
   unconfirmed. In part 2, people who verified them see that it changed.
4. **Signed calls.** A device with the identity puts a proof in its MLS
   credential: the account id, a zero byte, the identity's public key and its
   signature over the call's MLS signature key. A key package whose proof
   does not hold is refused; members show as `account:key`, `account:` (no
   proof) or `account:!` (a false proof). A copied proof is useless: the MLS
   leaf must also be signed with the call key's secret.

Part 2: comparing identity keys with someone (emoji and a QR code), signed
records of whom the user verified (kept on the server, signed by the user's
identity key), a shield in calls for verified people, and a yellow warning
when a verified person's key changes or they join without a proof.

## Consequences

- The vault can be guessed at offline by the server, as any password-sealed
  backup can: a weak password weakens the identity. The account keys are in
  the escrow anyway.
- Clearing a browser on a Google account makes that device unconfirmed until
  another device confirms it or the user starts over.
- Text messages are not covered: their keys are recoverable by the server
  (ADR 0032). The settings say so.
- The MLS credential grows by 97 bytes; older apps read the account id up to
  the zero byte.
