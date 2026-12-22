# ADR 0113: Twenty-third polish round: pictures and files

- Status: accepted
- Date: 2026-12-23

## Context

This round looked at pictures and files in messages, in both themes: one
picture, a tall one, two, three and five at once, and text, PDF, sound,
archive and other files. Four things stood out:

1. The window a picture opens in had no Close button and no name. Escape
   did not close it: the focus stays on the picture in its message, and the
   message list takes Escape there ("back to the message", ADR 0086) and
   stops it. Tab also left the window for the messages behind it.
2. With several pictures, the window showed only the one clicked.
3. Several pictures were laid out at their own sizes, side by side and
   under each other. Three made a long, ragged message.
4. Every file had the same paper mark. A long name was cut short with no
   way to read it.

## Decision

1. **The picture window is a real window.**
   - It has a bar at the top: the picture's name, Save and Close.
   - Focus starts on Close, Tab stays inside, and focus goes back to the
     picture when it closes.
   - It takes its keys first, so Escape closes it from inside a message.
   - It goes to the page's top layer (a portal), and a click there does
     not reach the message.
   - A click beside the picture closes it; a click on the picture does
     not.
   - The ground is dark in both themes, as pictures are best seen, so the
     app behind does not show through the name.
2. **The window steps through the message's pictures.** ←/→ and the round
   buttons on each side go to the previous or next one, round the end. The
   bar says where it is ("2 of 3"). With one picture there are no steps.
3. **Two to five pictures share one grid of even tiles**, at most 400 px
   wide. Each tile is filled, cropped to fit; the window shows the whole
   picture.
   - Two pictures sit side by side.
   - With three, one is large and two are beside it.
   - Four make a two by two.
   - Five make two tiles over three.
   - One picture still shows at its own shape.
   - Other files follow the pictures.
4. **Each kind of file has its own mark, in its own colour**, in the message
   and under the composer while it waits:
   - PDF: red.
   - Text and documents: violet.
   - Sound: green.
   - Archives: amber.
   - Others: the plain paper.
   The kind comes from the file's type, else from its name. A card shows
   the whole name when pointed at.

5. **Two things the full end-to-end run found.**
   - A call's line (ADR 0110) faded its time to 80%. In the light theme
     that left it under the contrast floor (4.0 against 4.5). The fade is
     gone; the line's muted colour is enough.
   - The inbox badge could miss an item. On opening, the badge clears at
     once and the server says so to every device (`inbox_seen`). When that
     word came after a newer item, it cleared that item too. Now
     `inbox_seen` also asks the server for the count. The inbox scenario
     waits until the server has the look before A writes.

## Consequences

- The order of a message's files changes on screen: pictures first, as
  one grid, then the rest. Nothing changes in what is sent.
- The e2e attachments scenario now opens a picture larger. It checks that
  focus starts on Close, that Tab stays inside, and that Escape closes it
  and gives focus back.
