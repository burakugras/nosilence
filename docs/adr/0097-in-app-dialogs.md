# ADR 0097: The app asks in its own dialogs, not the browser's

- Status: accepted
- Date: 2026-12-14

## Context

Renaming a channel or category opened the browser's `prompt`: a small grey
box at the top of the window, outside the app's look and its language for
the buttons. Burak asked for this to happen inside the app, and for any
other window like it to be found.

A search found 22 such windows:

- 2 `window.prompt`: renaming a channel and renaming a category;
- 20 `window.confirm`:
  - deleting a message, channel, category, emoji, sticker, sound or event;
  - ending a poll, deleting a reported message;
  - removing a member (two places), unbanning;
  - removing a friend, blocking (three places);
  - leaving a group;
  - leaving or deleting a community (two places);
  - deleting the account, starting over with a new call identity.

There was no `window.alert`.

Burak chose the recommended option for each part.

## Decision

1. **Renaming happens in the row** (`NameEditor` in `ChannelsSection`). The
   pencil turns the name into a field, focused with its text selected.
   Enter or the check saves; Escape or the cross puts the name back. The
   row's other tools are hidden, and the row cannot be dragged while its
   name is edited. Escape ends only the edit, not the settings dialog
   around it.
2. **One confirm dialog for the whole app** (`ui/confirm.ts`, `ConfirmHost`
   in `ui/Modal.tsx`, mounted once in `main.tsx`).
   - `confirmAction(text, action, { danger })` returns a promise of the
     answer.
   - The dialog shows the question and two buttons: Cancel and the action
     in words ("Delete", "Remove", "Block", "Unban", "End poll", "Leave
     group", "Delete account", …).
   - The action is red unless it undoes something; unbanning is not red.
   - It is an `alertdialog`, named by its question. Focus is trapped inside,
     and Cancel takes the focus, so a stray Enter does no harm.
   - Escape and a click outside answer no.
   - A second question answers the first with no.

## Consequences

- No `window.confirm`, `window.prompt` or `window.alert` is left in the
  client. The e2e runner now counts a browser dialog as an error instead
  of accepting it, so a new one is caught.
- The questions keep their existing words in all four languages. New
  button words are `ui.deleteIt`, `ui.removeIt`, `ui.blockIt` and
  `ui.unbanIt`.
- The unit tests mount `ConfirmHost` in their setup, as `main.tsx` does, and
  answer the real dialog instead of stubbing `window.confirm`. The e2e
  scenarios do the same through `confirmIn(page, action)`.
