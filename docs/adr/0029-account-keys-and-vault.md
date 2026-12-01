# ADR 0029: Account keys and the key vault

- Status: accepted
- Date: 2026-12-01

## Context

Voice is end-to-end encrypted (ADR 0007); text is not: the server can read messages and
the keys of attachments (ADR 0027). Burak chose to encrypt text end to end, but "like
Discord": no device approvals or recovery codes, and a person who signs in on a new
device sees their earlier conversations. Discord itself does not encrypt text end to
end, so two ways were weighed: (A) do what Discord does, messages encrypted at rest
with keys the server holds; or (B) end-to-end encryption whose keys are opened by the
password. Burak chose B.

The work is split into phases, each its own pull request: **E1** account keys and the
vault (this ADR); **E2** encrypted community channels; **E3** encrypted direct and
group conversations; **E4** search on the device and removing the server's plain text
and search columns; **E5** recovery from a signed-in device and verifying people.

## Decision

**One key pair per account, the same on every device.** Each account has an X25519
key pair (to encrypt keys to it, from E2) and an Ed25519 key pair (to sign). Keys are
per account, not per device, so there is nothing to pair or approve: any device that
can open the vault has them.

**The vault: the secret keys, sealed on the device.** The server stores the public keys
and the vault: the secret keys encrypted with AES-256-GCM under a vault key the server
never sees. `GET /api/me/keys` returns it, `PUT /api/me/keys` stores the first keys
(or replaces them with `replace: true`, see below).

**The password opens it, and the server never sees the password.** The app stretches
the password with Argon2id (64 MiB, 3 passes, 1 lane; about 0.25 s in Chrome here)
and the account's 16-byte salt into 64 bytes: the first 32 are the **login key**,
sent in place of the password (the server hashes it with Argon2id as before, ADR 0003);
the last 32 are the **vault key**. Before signing in the app asks for the salt
(`POST /api/session/salt`); unknown emails get a made-up salt that stays the same, so
the answer does not reveal who has an account. Signing up and resetting the password
send a new salt. The Argon2 code is the RustCrypto `argon2` crate in the WebAssembly
module (`client/mls`); its output matches Node's `crypto.argon2Sync`, which the test
tools use.

**Signing in on a new device** with email and password opens the vault on the way:
the user sees no extra step. The keys are kept in the browser's (or the desktop
WebView's) IndexedDB until the user signs out.

**Accounts without a password** (Google) choose a **message password** once, and type
it when they sign in on a new device. Its salt is stored with the vault.

**After a password reset** the vault is still sealed with the previous password. The
app asks for it once ("Your messages are locked with your previous password"); opened,
the same keys are sealed again with the new password, so no other device asks again.
Without the previous password the user may **start over** with new keys: new messages
work, earlier ones stay unreadable. E5 adds opening the vault from another signed-in
device. New or replaced password-account keys are sealed only with the vault key of a
sign-in on that device, which the server checked, never with a typed password that
might be mistyped.

## Consequences

- What protects the messages is the password: someone who controls the server may try
  to guess it against the vault. Argon2id makes each guess cost 64 MiB and about a
  quarter of a second; a weak password is still weak. Passwords keep their 12-character
  minimum, now checked only in the app (the server sees login keys).
- Keys in IndexedDB can be read by script running in the page; the strict Content
  Security Policy and the absence of third-party script are what guard against that.
- Accounts made before this change cannot sign in (their stored hash is of the
  password, not of a login key). There are no real users yet; development accounts are
  made again.
- `tools/e2e` signs in through the sign-in page and checks that the password is never
  sent, that a second device gets the same keys and that signing out removes them;
  netlab derives login keys the same way.
- Until E2 nothing is encrypted to these keys yet; every account gets them first.

## Amendment (2026-12-03)

Since ADR 0032 the server keeps an escrow of account and message keys, so a forgotten
password loses nothing and new members never wait: text is encrypted, but not end to
end. The message password and the screens for a reset password are gone; the vault stays.
