# ADR 0099: Twelfth polish round: in the middle of a conversation

- Status: accepted
- Date: 2026-12-15

## Context

This round looked at the moments in between, in both themes:

- the toolbar on a hovered message, replying, editing and reacting;
- starting a thread;
- a person's card and the status menu;
- inviting people.

Four things stood out:

1. "Invite people" opened the whole community settings at Invites. There a
   link had to be configured and made before anything could be copied.
2. A person's card, opened by an owner, listed Time out, Remove from
   community, Ban, Report and Block, all in red.
3. The status menu sat a few pixels in from the user panel, so letters of
   the list behind it showed at its left edge.
4. Editing a message showed the browser's resize grip in the field's
   corner, and the field did not grow with the text.

Burak chose all four.

## Decision

1. **A quick invite dialog** (`InviteDialog`, opened with `openInvite`):
   - A link is made as the dialog opens (7 days, 5 uses) and shown with
     Copy.
   - Its terms are one line: "Lasts 7 days, 5 uses." "Change" unfolds the
     two choices and "Make a new link".
   - "Manage invites" leads to the full list in settings.
   - The link made for a community is kept for the session, so opening the
     dialog again shows the same link instead of making another. The server
     stores only a fingerprint, so a link cannot be shown twice from there.
   - The choices moved to `inviteChoices.ts`, shared with the settings
     section.
2. **A menu's removing actions read like the others**, and turn red only
   when pointed at or focused. This follows the row tools of ADR 0095. It
   applies to every `.menu .danger-item`: the person's card, the member
   card and the community menu.
3. **The status menu lines up with the user panel.** `Popover` gained
   `align="box"`, which puts its left edge on the box it sits above.
4. **The edit field grows with its text** (`field-sizing: content`, at
   most 240px) and has no grip. Browsers without `field-sizing` keep two
   rows and scroll.

## Consequences

- Every opening of "Invite people" in a new session makes one invite. That
  is the price of a link ready at once. Unused ones expire on their own and
  can be revoked from settings.
- Red no longer marks removing actions at rest. The confirm dialog
  (ADR 0097) still asks before anything is removed.
