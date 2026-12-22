# ADR 0107: Eighteenth polish round: account and security

- Status: accepted
- Date: 2026-12-22

## Context

This round covered the account side in both themes: signing in, signing
up, forgetting the password, the reset and confirmation links (working and
not), and the Username and privacy, Call identity, Security and Account
settings. Four things stood out:

1. Some messages came straight from the server in a raw form. A wrong
   password said "wrong email or password", lower case with no full stop. A
   broken confirmation link said "link is invalid or has expired Sign up
   again or ask for a new link by signing in.", two sentences run together.
2. The password could not be changed in Settings. The only way was the
   "Forgot your password?" email, which signs every device out.
3. In the two-step verification setup, an error under the code field pushed
   the buttons down, and the field's label was set larger than every other
   form label.
4. A used or expired reset link opened the form as if it worked. The person
   found out only after typing a new password and sending it.

## Decision

1. **Server messages are full sentences.** "Wrong email or password." and
   "This link is invalid or has expired." (the second already existed for the
   two-step recovery link), in all four languages.
2. **Settings → Security has a Password form**, above two-step verification,
   for accounts with a password (an account that only signs in with Google
   has none, and the form is not shown). It asks for the current password
   and a new one.
   - The client checks both first: the current one must be given, and the
     new one must meet the usual rules and differ from it. The problem is
     said under its field, which takes the focus (ADR 0104).
   - Both passwords leave the device only as login keys (ADR 0029): the
     current one with the account's salt, the new one with a new salt.
   - `PUT /api/account/password` checks the current login key, saves the new
     one and its salt, and signs out every other session (their live
     connections are closed). The session in use stays.
   - Wrong current passwords count against the account's sign-in limit
     (`sign_in_email`), so this is no faster way to guess the password.
   - The form says "Password changed. Your other device was signed out."
     (or the number of devices) and the device list is read again.
   - The keys on this device are sealed again into the vault with the new
     vault key, behind the form, so the next password sign-in elsewhere opens
     them from the vault. If that fails, they open from the escrow, as after a
     reset (ADR 0032).
3. **The code field keeps a line for its error**, so the buttons below stay
   put, and its label is set like the other form labels.
4. **A reset link is checked when its page opens.**
   `POST /api/accounts/password-reset/check` says whether the token still
   works without using it, limited per IP address like signing in. A link
   that does not work says "This link is invalid or has expired." with "Ask
   for a new link". When the check cannot be made (offline), the form shows,
   and a link that stopped working by the time of sending gets the same
   notice.

## Consequences

- Changing the password does not ask for a two-step code. The current
  password and a signed-in session are both needed, the same as deleting the
  account.
- The reset check tells whoever holds a token whether it works. Tokens are
  long and random, and the check is limited like signing in, so it does not
  help guess one.
- Tests:
  - server: the password route (a wrong current password, a short new one,
    other sessions signed out, this one kept, the new salt saved, a
    Google-only account refused) and the reset check (works twice, refused
    once used);
  - client: the Password form (checks, focus, success, a wrong current
    password under its field, the keys resealed) and the reset page (a bad
    link at once, a good link, offline);
  - e2e: `66-password` (a wrong current password; a change that signs the
    other device out and keeps this one; the vault sealed with the new salt;
    signing in with the new password; a reset link that does not work).
