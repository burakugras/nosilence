# ADR 0083: The voice room as plain cards

- Status: accepted
- Date: 2026-12-13

## Context

The voice room's page (ADR 0071) drew its people round a table seen at an
angle, with a fake 3D side and a dashed rug. Burak asked for a nicer table and
"Join the room" button.

Two drawn redesigns followed, and Burak turned both down:

- a flat table seen from above, with chairs ("not creative enough");
- a lounge at night with a window, shelf, lamp, plant, rug, coffee table and
  poufs.

He found the hand-drawn style cheap. Asked for a direction, he chose to drop
the scene for plain cards.

## Decision

- No drawing. The people in the room are large cards side by side, centred and
  wrapping, in the same language as the call cards in the members column:
  - avatar, name, and the microphone and sound icons (ADR 0082);
  - who speaks is framed in green, with a wave from the avatar.
- "Join the room" is a plain green pill under the cards.
- An empty room shows a quiet line with a speaker icon in place of the cards.
- The cards list is named "In the room".

## Consequences

- The seat geometry (`voice/seats.ts`) and the table mode of `VoiceCards` are
  gone; `VoiceCards` takes `room` instead.
- The page head is as tall as its cards, not a fixed 340px stage, so the chat
  under it has more room.
- Hand-drawn SVG scenes are not used for this kind of part again; personality
  stays in illustrations made with care (the lobby band) and colour.
