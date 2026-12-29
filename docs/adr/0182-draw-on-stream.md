# 0182: Drawing on a stream

Date: 2026-12-29

Builds on [ADR 0026](0026-screen-sharing.md) (screen sharing), the whiteboard's
messages ([ADR 0133](0133-call-whiteboard.md)) and the window outside the app
([ADR 0166](0166-stage-outside.md)).

## Context

Who watches a stream says "go over there" and has no way to show where. Three
designs were drafted: a pencil button, drawing at once without a button, and
freezing the picture to draw on it.

## Decision

- **A pencil button** in the header of the large stream (Burak's choice). With
  it on, the pointer draws, and five colours and undo lie over the picture's
  lower edge. Pressed without moving, it leaves a ring: "look here".
- **It goes by itself**: a line stays five seconds, then fades in one.
- **Everyone's name is at their line**, and each person starts with a colour
  picked from their id.
- **The one who shares decides**, with a switch in the stream's menu, on at
  first (Burak's choice) and kept on the device. A no takes the lines away and
  turns the viewers' pencil off.
- **"See your stream"** in the same menu: the sharer had no view of their own
  stream, so of no drawing. It is the ordinary stage, without sound, so it also
  goes to the window over other programs. The first drawing in a share is told
  by a notice.
- **Points belong to the picture**, not to the box around it: a line lies on
  the same thing on every screen, whatever its shape.

## Security

- Lines are data messages of the call, encrypted with its key. The server sees
  and keeps nothing, nor does any device after six seconds.
- Every device drops lines on a stream whose sharer said no, so a changed app
  cannot draw for the others. Who missed the no is told again when they draw.
- A no counts only from the one it is about, an undo only for one's own line.
  Points and colours are checked, and one person has at most 60 lines at a time.

## Consequences

- The sharer does not see the drawings over the game itself, only in their view
  of the stream. Sharing the whole screen with that view on it shows it within
  itself.
- An older app ignores the messages, also a no: it only misses the feature.
- Freezing the picture can come later as a button beside the pens.
