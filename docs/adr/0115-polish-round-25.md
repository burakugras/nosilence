# ADR 0115: Twenty-fifth polish round: notification levels in sight

- Status: accepted
- Date: 2026-12-23

## Context

This round looked at the notification levels (ADR 0018) in both themes: the
channel bell, the community and conversation bells, Settings →
Notifications and the status menu. The menus work. What was missing is any
trace of a choice once its menu has closed:

1. **A channel set to "Only mentions" or "Nothing" looked like any other.**
   Its bell shows only on hover, so nothing on the row said it had a level
   of its own. "Nothing" faded the name; "Only mentions" left no mark at all.
2. **A conversation's level was not in the conversation list.** A muted
   conversation still showed its unread count and looked like the rest.
3. **A timed level ("1 hour") said its end only inside its menu.**

## Decision

- A channel with a level of its own (`has-level`) keeps its bell in sight on
  its row, at 70% opacity, full on hover and focus. The row makes room for
  it, so the unread count stays visible beside it. A voice channel does the
  same, with its capacity ("0/8") beside the bell rather than under it.
  A channel that only follows its community's level shows no bell, as before:
  the mark means "this one differs".
- A conversation with a level of its own other than all messages shows the
  level's icon after its name in the list. "Nothing" fades it like a muted
  channel and hides its unread count.
- `levelNote(setting)` says a setting in words: "Only mentions", or
  "Nothing, until 13:05" while a timed one lasts (with the date when it ends
  on another day). It is the tip of the channel and conversation bells and of
  the list mark, and it is added to their accessible names, so a screen reader
  hears the level and its end too.

## Consequences

- The levels keep their icons (megaphone, @, crossed-out megaphone, ADR 0018);
  only where they show changes.
- The community list already fades a muted community; a community set to only
  mentions still has no mark there. It shows in the community's own menu.
- Tests: `levelNote` in `levels.test.ts`, the conversation list in
  `social.test.tsx`, and the E2E scenario `68-levels` (the bell in sight, its
  tip, a timed level's end, a muted conversation's mark and name).
