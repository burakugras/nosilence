# ADR 0081: Steady end-to-end runs

- Status: accepted
- Date: 2026-12-13

## Context

Three end-to-end scenarios failed now and then in full runs and passed alone:

- **two-factor recovery** used the same account in every run. The server
  sends an address at most three emails an hour and drops the rest silently
  (as for password resets). A fourth run within an hour got no email.
- **community colour** started from the colour the community's id picks.
  About one run in eight that was already Mint, so the scenario clicked Sky
  and then Mint at once. Each click sent its own change; when Sky's arrived
  last, the community stayed Sky. That is a bug in the app too: quick clicks
  could leave an earlier colour.
- **inbox** hovered a message, then clicked Reply in its toolbar. Meanwhile
  the "New" line above went away and the row moved from under the pointer;
  the toolbar hid and the click waited 30 seconds. Nine other scenarios used
  the same hover-then-click.

## Decision

- The colour setting sends one change at a time. A choice made while one is
  on its way waits and is sent next; choices in between are skipped. The
  choice shows until the server has it.
- `freshAccount(key)` makes an account for one run only; two-factor recovery
  uses it.
- The colour scenario sets Sky through the API first, so every run takes the
  same path.
- `messageAction(row, name)` hovers a message and clicks its toolbar button,
  hovering again if the row moved. All hover-then-click steps use it.

## Consequences

- A unit test checks that three quick colour clicks send the first and the
  last, in order. It fails without the change.
- Each two-factor recovery run leaves one more test account in the dev
  database, like the sign-up scenarios.
