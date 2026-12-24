# ADR 0112: Twenty-second polish round: finding calls

- Status: accepted
- Date: 2026-12-22

## Context

Trying calls (ADR 0110, 0111) by hand showed three things:

1. On the ringing card, the phones on Decline and Accept sat off the middle
   of their round buttons. The phone icon's drawing was centred on (11.5,
   12.5) in its 24-unit box, not on (12, 12). Turned 135° for Decline, the
   offset grew.
2. The card in the bottom right corner (ADR 0111) was easy to miss. The
   user did not see it at first.
3. A missed call could be found only in Catch up and in its conversation.
   The inbox (ADR 0049), where the user goes for what needs them, had none.

## Decision

1. **The phone sits in the middle of its button.**
   - The main cause was the buttons' own padding. The ringing buttons took
     the app's 16 px side padding, which left 8 px of room in a 40 px
     button and pushed the phone 5 px right. They have no padding now.
   - The path also moves half a unit right and up, so the drawing is
     centred in its box. Every phone in the app (buttons, lines, marks)
     gains from that.
   - Measured in the browser: the phone's centre is the button's centre on
     both buttons.
2. **The card sits top right, just under the header, and breathes.**
   - Under the header, so the header's buttons stay usable. It covers the
     top of the members list only while it rings.
   - It slides in, and a soft green ring grows from the caller's picture and
     fades, every 1.6 s. The picture's holder is exactly the picture's box
     (a grid, not a line of text that was 6 px taller), so the ring is a
     circle around it.
   - With reduced motion, neither moves.
   - This replaces ADR 0111's bottom right corner. The user chose top right,
     where the eye goes first.
3. **Missed calls are in the inbox, with a filter of their own.**
   - The inbox gets a fourth filter, Missed calls. All shows them too, and
     they count in the badge.
   - A missed call is a call in one of the user's conversations, direct or
     group, that they were not in. That includes a group call others
     answered.
   - The call's line now records who was in it (`joined_ids`). The server
     tells the others (`inbox_new`), so their badge grows live.
   - Lines from before this have no such list. Of those, only the ones
     nobody answered count.
   - A missed call comes whatever the group chats setting is, since a call
     is not a message. The user's own calls and calls from people they
     blocked never come.
   - The item says where the call was (Direct message, or the group's
     name), shows "Missed call" in red with the laid-down phone, and opens
     the conversation.

## Consequences

- Declining a call also leaves it in the inbox as missed: the user was not
  in it. Telling a declined call from one that rang out would need the
  server to keep the decliners as well. Done in
  [ADR 0130](0130-declined-calls.md) (2026-12-24).
- `joined_ids` goes to the conversation's members with the line. They could
  already see who was in the call while it was going on.
- The e2e calls scenario now opens B's inbox, picks Missed calls, finds the
  declined call and opens the conversation from it.
