# ADR 0143: A polish round: new group, a call's latecomers, saved and events

- Status: accepted
- Date: 2026-12-25
- Builds on: [ADR 0140](0140-polish-inbox-and-call-list.md) (the call list
  scrolls on joining, the friends page in the middle)

## Context

A polish round through screens not looked at for a while (pinned and saved
messages, the invite, a person's card, events, a new group, a call) found:

- The new group page sat at the left of a wide window, and its "Chosen 0 of
  9" count stood 8px in from the cards under it.
- In a call, the channel list scrolled to the user's channel on joining
  (ADR 0140), but not when someone joined after: the newcomer's row was
  added at the list's foot, under its fade.
- The empty saved messages read "Point at a message and choose the
  bookmark, Save message: it waits here", which does not parse well.
- The empty events dialog had more room under its button than over its
  mark.

## Decision

- A narrow page (new group, invite, not found) is centred in the main
  column, as Friends is. The count drops the section title's side padding.
- When the number of people in the user's call channel changes, the list
  scrolls that channel into sight again, but only if its top is in sight:
  a user reading other channels is not pulled away.
- The saved messages hint is one sentence in each language: "To keep a
  message here, point at it and choose the bookmark (Save message). Only you
  see what you save."
- The empty events dialog's message takes `--space-4` above and below and
  its button no bottom margin.

## Consequences

- The e2e scenario `polish gather` checks the events balance, the saved
  hint, the new group page's centring and alignment in both themes, and a
  latecomer in sight in the channel list (it fails without the change).
