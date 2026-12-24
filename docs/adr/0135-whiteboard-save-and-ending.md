# ADR 0135: Saving the whiteboard, and who may end it

- Status: accepted
- Date: 2026-12-24
- Builds on: [ADR 0133](0133-call-whiteboard.md) (the call's whiteboard)

## Context

The whiteboard of ADR 0133 had no host: anyone in the call could clear it
or end it for everyone, and the drawing was gone when the call ended. Burak
asked for two changes: a way to keep the drawing, and only the one who
opened the board, the community's owner and its moderators may end it.

## Decision

**Two ways to keep it.** The toolbar gets two buttons, both off while the
board is empty:

- *Save as a picture* draws the board again on a 1920 × 1080 canvas, in the
  paper and inks of the user's theme (what they see), and downloads it as a
  PNG named `Whiteboard 2026-12-24 21.30.png` (local time).
- *Send the picture to the chat* uploads the same PNG as an encrypted file
  and sends it, with no text, to the call's chat: a voice channel's own chat
  (ADR 0037) or the conversation of a conversation's call. It goes the way
  any picture goes there, so slow mode, timeouts and the server's checks
  apply. A toast says it was sent, or that it could not be.

**Who may clear it or end it.** The one who opened it and, in a community,
its owner and moderators. Burak chose that clearing follows the same rule:
it takes away everyone's drawing as surely as ending does. Anyone still
draws, erases whole lines and takes back their own. When the opener has
left the call, anyone may clear or end it, so a board is never stuck open
for lack of someone allowed (Burak's choice over closing it when the opener
leaves, which would lose the drawing on a dropped connection). A call in a
conversation has no moderators: there it is only the opener, or anyone
once they have left.

The buttons are hidden for those who may not use them; the header still
says who opened it.

**Every device checks.** The board has no server, so each device decides
for itself whether a clear or an end it receives counts. The sender of a
data message is the participant identity LiveKit gives it, which comes from
the token our server signs (the user id), so it cannot be made up. The
opener is whoever sent the opening message (an opening naming someone else
is dropped), and a later full copy for a newcomer cannot change it. Roles
come from the community's member list, loaded when the call starts; a clear
or an end from someone not seen as a moderator loads the list again before
it is dropped, for a moderator made during the call.

## Consequences

- No server change. The rule holds against a changed app: its clear or end
  is ignored by everyone else's.
- A newcomer learns who opened the board from the member who sends it the
  board (ADR 0133). That member could lie; the cost is one newcomer seeing
  the wrong opener, not a board ended against the rule for the others.
- The saved picture follows the user's theme: the dark theme saves a dark
  board. A light copy can be had by switching the theme first.
