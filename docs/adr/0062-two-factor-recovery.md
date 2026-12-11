# ADR 0062: Getting back in after losing the authenticator and the recovery codes

- Status: accepted
- Date: 2026-12-12

## Context

With two-step verification on (ADR 0058), someone who lost both the
authenticator app and every recovery code was locked out for good: the
password reset does not turn it off, on purpose. The way back must not undo
the protection. The password can be reset by email, so a way back by email
alone would let anyone holding the mailbox take the account, two-step
verification or not.

Burak chose the password (or Google), a link sent to the account's email and
a waiting time of three days, over the same without a wait (the email alone
would then be enough, through a password reset) and the password with a wait
but no email (a leaked password alone would start it).

## Decision

**Asking.** The code step of signing in (after the password, Google, or the
desktop app's Google handoff, so with a sign-in ticket) has "Lost both?". It
explains the wait and emails a link (`two_factor_recovery` token, one hour,
valid only while the email is unchanged), as rate limited as a password
reset. If a request already waits, it says so instead.

**Starting the wait.** The link's page starts it only when its button is
pressed (a mail scanner opening the link changes nothing). The account then
has `two_factor_recovery_at`, three days ahead, set by a conditional update
(two clicks start one wait). An email says when it can be finished and has a
cancel link (`cancel_recovery` token, four days).

**Meanwhile.** Every signed-in device shows a warning on every page, at once
(`two_factor_recovery` on the user's topic, and on load), leading to Settings >
Security, where the request can be cancelled. It is also cancelled by the
email's link, and by signing in with an authenticator or recovery code (the
code was not lost after all). Turning two-step verification off clears it.
Each cancel is emailed.

**Finishing.** After the wait, the code step of signing in shows "Turn it off
and sign in": two-step verification goes off (secret, recovery codes and the
request, conditional on the same request still waiting), every session is
signed out and its connections closed, this device signs in, and an email
says so. Before the wait it is refused with the time.

## Consequences

- Losing everything is no longer final, and costs three days.
- Taking an account now needs the password (or Google), the mailbox and three
  days in which the owner does not look at a signed-in device or the email.
  An owner with no signed-in device and a lost mailbox can be ahead of only
  by the email's cancel link.
- The server tests cover the whole path, including finishing (the wait is
  moved back in the database); E2E scenario 44 covers asking, the link, the
  warning on a signed-in device, and cancelling.
