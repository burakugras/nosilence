# ADR 0083: A flat room table

- Status: accepted
- Date: 2026-12-13

## Context

The voice room's scene (ADR 0071) drew the table as a squashed ellipse with a
fake 3D side. The side was a muddy brown mixed from the rim colour, and the
dashed rug was an ellipse that people sat over the edge of. "Join the room"
took the table's 50% radius, so it was an ellipse too. Burak asked for a
nicer table and button.

Options: a flat top-down table, a cleaned-up 3D table, or a table made of
abstract shapes like the lobby band. Burak chose the flat one.

## Decision

- Seen from above and flat:
  - a soft floor in the community's colour;
  - a rounded table in its two colours (top, rim and a scatter of dots);
  - chairs around it.
- Empty chairs show too, so an empty room looks like a place to sit. There
  are at least six chairs and one more than the people, up to twelve; a
  larger room gets one seat per person. People take the chairs from the
  bottom middle around.
- "Join the room" is a plain green pill in the middle of the table.

## Consequences

- `seat(i, count)` moved to `voice/seats.ts`, with a unit test.
- The scene keeps its height, controls and folding; only the drawing changed.
