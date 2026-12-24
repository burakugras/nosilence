# ADR 0133: A whiteboard in calls

- Status: accepted (who may clear or end it: [ADR 0135](0135-whiteboard-save-and-ending.md))
- Date: 2026-12-24
- Builds on: [ADR 0127](0127-watch-a-video-together.md) (data messages in a call, the stream's place)

## Context

People in a call want to sketch something together: a plan, a map, a
lesson. Burak chose a simple board: a pen, a few colours, two thicknesses,
an eraser, undo and clear, with each line's author shown, opened from the
voice panel's play menu.

## Decision

**Lines as encrypted data messages.** Like the video played together, the
board travels as data messages of the call (topic `nosilence.board`),
encrypted with the call's key. The server stores nothing. Points are whole
numbers from 0 to 10,000 across and down a 16:9 board, so every screen draws
the same picture at its own size. A line is sent in pieces every 50 ms
while it is drawn and ends after 1,000 points, so a message stays small.

**No host.** Anyone opens the board, draws, erases whole lines (anyone's),
clears it or ends it for everyone (both asked first). Undo (also Ctrl+Z)
takes back the user's own last line. Messages about a line count only from
its author, as LiveKit says who sent them; points and colours are checked.
Two boards opened at once: the earlier stays.

**Joining later.** Someone who joins gets the board from the one already
there with the smallest id (so only one sends), in pieces of at most 12 KB.
Leaving the call forgets the board; it lives as long as someone in the call
has it.

**On screen.** The play button's menu (now "Together: a video or the
whiteboard") has a Whiteboard item; while a board is there the button
shows it again. It takes the stream's place over the main column, below a
toolbar: pen and eraser, eight colours (ink, the text colour, and red,
orange, yellow, green, teal, blue, purple, each drawn for the theme), thin
and thick, undo and clear. While someone draws, their name follows their
pen and fades 1.5 s after. A screen being watched, or a video played
together, takes the place first; the board waits behind it. Each person can
hide it; "End the whiteboard for everyone" closes it.

## Consequences

- No shapes, text or saving as a picture yet (Burak chose the simple board).
- The canvas is drawn whole on each change, enough for some hundreds of
  lines.
- The drawing area is pointer only; its tools are buttons that work from
  the keyboard.
