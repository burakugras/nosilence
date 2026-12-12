# ADR 0077: The ways in

- Status: accepted
- Date: 2026-12-12

## Context

The third polish tour (ADR 0076) also looked at how people arrive:

- An invite link opened while signed out showed only "Sign in to accept your
  invite." above the sign-in form. It did not say which community. The
  invite preview needed a session.
- Moving to "Create an account" lost the invite: after signing up, the app
  opened Catch up, not the invite. Google's sign-in, which leaves the page,
  lost it too.
- Signed in, the invite page was a plain heading, a line and a button.
- An address the app does not know opened Catch up without a word.
- An empty events list put "New event" above the empty message, on the
  left.

Burak chose this package ("B"). For the invite he chose to show the
community's name and colour to anyone who holds the link.

## Decision

- **The invite preview needs no session.** `POST /api/invites/preview`
  moves out of the signed-in scope. It answers the community's id, name and
  colour, and nothing about its people or channels. It is limited to 30
  requests a minute per IP address (`invite_preview`), so tokens cannot be
  tried in bulk. Joining still needs an account.
- **An invite card** (`InviteCard`): the community's mark and "You are
  invited to <name>" as a heading. Signed out, it stands above the sign-in
  and sign-up forms with "Sign in or create an account to join." Signed in,
  it holds "Join <name>" and "Not now".
- **The invite is kept for the tab** (`sessionStorage`) when opened signed
  out. Once the account is ready, it opens. "Ready" means signed in, a
  username chosen and keys opened. This works the same after a password,
  sign-up or Google. A card for an invite that no longer works says so, and
  the invite is not kept.
- **Not found.** Signed in, an address that is not one of the app's pages
  shows "Nothing lives at this address." with a link to Catch up. The sign-in
  pages and the old settings addresses still lead home.
- **Empty events.** With no events, "New event" sits under the message, in
  the middle. With events, it stays above the list.

## Consequences

- Anyone with a link learns the community's name and colour. This is the
  same as for a signed-in stranger before.
- Several servers will need a shared rate-limit store (as ADR 0009 says).
- Tests clear `sessionStorage` after each test, so a kept invite cannot open
  in the next one.
- e2e `56-entry-pages` opens an invite signed out and moves through sign-up
  and sign-in. It also checks that the invite opens afterwards, the not-found
  page and the empty events list.
