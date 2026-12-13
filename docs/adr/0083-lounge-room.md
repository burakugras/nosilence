# ADR 0083: The voice room as a lounge at night

- Status: accepted
- Date: 2026-12-13

## Context

The voice room's scene (ADR 0071) drew the table as a squashed ellipse with a
fake 3D side. The side was a muddy brown mixed from the rim colour, and the
dashed rug was an ellipse that people sat over the edge of. "Join the room"
took the table's 50% radius, so it was an ellipse too. Burak asked for a
nicer table and button.

A first try drew the table flat, seen from above, with plain chairs. Burak
found it dull and asked for something more creative. Three scenes were
sketched: a lounge at night, a campfire and an abstract sound stage like the
lobby band. Burak chose the lounge.

## Decision

- The scene is a small room at night, in its own colours in both themes, like
  a picture:
  - a wall with a window on the city and the moon, and a shelf;
  - a floor lamp with its light, and a plant, when there is room beside the
    rug (hidden under 900px);
  - a striped rug with a dotted edge in the community's colour;
  - a coffee table in the community's two colours (top and side), with a mug,
    a game pad and a bowl of snacks on it.
- The people sit round the table on a flatter ring, below the wall. Empty
  seats are poufs, each its own colour, so an empty room looks like a place to
  sit. There are at least six seats and one more than the people, up to
  twelve; a larger room gets one seat per person. People take the seats from
  the bottom middle round.
- "Join the room" is a plain green pill on the table.
- The furnishings are drawn in SVG by hand (`communities/RoomDecor.tsx`): flat
  shapes, no text, no people. They are hidden from screen readers.

## Consequences

- `seat(i, count)` moved to `voice/seats.ts`, with a unit test.
- The scene keeps its controls and folding; it grows from 340px to 380px (300px
  when narrow) to fit the wall above the people.
- The names under the avatars are light on the night floor in both themes.
