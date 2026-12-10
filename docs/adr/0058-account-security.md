# ADR 0058: Two-step verification and signed-in devices

- Status: accepted
- Date: 2026-12-11

## Context

A password (or a Google account) was the only thing between a stranger and an
account. Nothing showed where an account was signed in, and the only way to
end a session on another device was to reset the password, which signs out
everywhere. Before real people use Nosilence, Burak chose to close this gap
first. His choices:

- two-step verification with an authenticator app (TOTP) and recovery codes,
  not an emailed code (the password reset already goes through email, so an
  emailed code adds little) and not passkeys (support in the desktop app's
  WebView is unclear);
- with it on, Google sign-in asks for the code too;
- the devices list shows a device label and times, not IP addresses.

## Decision

**Codes.** RFC 6238 codes: HMAC-SHA1, 30-second steps, six digits, written in
`Nosilence.Accounts.TOTP` (about 60 lines, no new server dependency). A code
is accepted for the current step and one either side. The last accepted step
is stored, and a code is accepted only for a later step, with one conditional
update, so a code someone watched being typed cannot be used again, not even
by two requests racing each other.

**Turning it on.** `POST /api/account/two-factor/setup` makes a 160-bit secret
and returns it as Base32 text, as an `otpauth://` link (shown as a QR code)
and sealed in a 15-minute setup token. Nothing is stored until the first right
code comes back with the token (`POST /api/account/two-factor`), so an
abandoned setup leaves nothing behind. The secret is then stored encrypted
(`Plug.Crypto.MessageEncryptor`, keys derived from the secret key base), so a
copy of the database alone does not reveal it. Changing the secret key base
therefore turns these secrets unreadable; such a change must turn two-step
verification off for everyone first.

**Recovery codes.** Ten single-use codes (`abcd-efgh`, 40 bits each) are shown
once when it is turned on, and again when new ones are made (which needs a
code). They are stored as SHA-256 hashes; a used one is removed in the same
conditional update that accepts it. They also work to turn it off.

**Signing in.** With it on, the right password, Google sign-in on the web, or
the desktop app's Google handoff gives a sign-in ticket (`users_tokens`,
context `two_factor`, 10 minutes) instead of a session. The web keeps the
ticket in an HttpOnly cookie, so page scripts never see it; the desktop app
gets it in the reply. `POST /api/session/two-factor` takes the ticket and a
code, spends the ticket and creates the session. After a password, the keys
derived from it wait in the app until the code is accepted, then open the
account's keys as before (ADR 0029). Codes tried are limited to five a minute
per account (`two_factor`), with the same growing penalty as sign-in, counted
across tickets.

**Signed-in devices.** Each session row now keeps a device label made from
the user agent when it was created ("Firefox on Windows", "Nosilence app on
Windows"; the agent itself is not kept) and when it was last used (written at
most every five minutes). Settings > Security lists them, this device first,
and signs out one or all others. The real-time connection ticket now names
its session; signing a session out sends `session_ended` on the user's topic
and the connections of that session close at once. Signing out of this
device now closes only this device's connections (it used to close all of the
user's, which then reconnected).

**QR code.** `uqr` 0.1.3 (MIT, no dependencies) encodes it in the app; the
app draws the squares as SVG. The secret never leaves the device for this.

## Consequences

- An account with it on cannot be opened with the password alone, nor with
  the Google account alone.
- Losing the phone and every recovery code locks the account out: there is no
  support path yet. The password reset does not turn two-step verification
  off, on purpose (it only proves the email).
- People can see and end their sessions without resetting the password.
- The E2E scenario 42 turns it on, signs in on a second browser with a
  recovery code, signs that browser out from the list and turns it off again.
