# ADR 0071: A voice room's scene

- Status: accepted
- Date: 2026-12-12

## Context

A voice room had no place of its own. The people in a call showed as plain
cards in the narrow members column (ADR 0026). The lobby had one "LIVE" line.
A voice channel's page held only its chat (ADR 0037). Who was speaking showed
only as a green frame. The design tour after ADR 0068 proposed a signature
"live room".

Burak chose:

- a page for the room, over the alternatives of livening the members column
  or the lobby card;
- people seated around a table, over a grid stage or floating bubbles.

## Decision

- **The voice channel's page shows the room above its chat.** It sits under
  the header, in the space `TextChannel` already gives to a notice. The
  sidebar's chat link ("Room and chat") and the lobby's "Open room" lead to
  it.
- **A table in the community's two colours.** The colours come from the
  community mark (ADR 0055):
  - the table has its top, a rim and a scatter of dots, with a darker edge
    for depth;
  - a dashed rug lies under it;
  - the seats are placed round an ellipse on a ring of fixed width (at most
    640 px), so people stay close to the table on wide screens.
- **Seats are the members column's voice cards with a `table` layout.**
  - The seat behaviour stays the same: camera on the card, "LIVE" and its
    watchers, the per-person volume card, "muted for you", the sound effect
    badge and the verified shield.
  - Seats go evenly round the ellipse. One person sits at the bottom, two at
    the sides, three or more round the top.
  - Seats are centred with the CSS `translate` property, so the join pop
    from ADR 0068 (a transform) adds to it.
  - The scene's list is named "Around the table", so it does not clash with
    the column's "In the call".
- **Who speaks:** a green ring and a wave going out from it. In the sidebar's
  voice list, a glow. The motion runs only without reduced motion; with it,
  the ring stays still.
- **The room's header line:**
  - how many are here, and "You are here";
  - the call's own controls when the user is in this room: mute, deafen,
    camera, screen and leave;
  - a fold button that hides the stage and leaves the chat more room.
- **Not in the room:** "Join the room" sits in the middle of the table. When
  the user is in another call, it reads "Join here (leaves …)". Actions that
  need the call, such as watching a stream, are left out. Speaking is shown
  only for the user's own call, because only that is known.

## Consequences

- Client only. The room uses the presence it already had (`live.online` with
  `voice_channel_id`) and the call's stores.
- The stage is 340 px high (260 px in a narrow channel). On a short window
  the fold gives the chat its room back.
- The members column's voice tab stays as it was, for following a call from
  any page.
