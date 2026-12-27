# ADR 0163: A small stage away from the call's page

- Status: accepted
- Date: 2026-12-27
- Builds on: ADR 0026 (screen sharing), ADR 0044 (camera), ADR 0127 and 0133
  (video together, whiteboard); replaces the fallback place of ADR 0103

## Context

What a call had on its stage followed the user to every page at full size. In
another channel, or at Home, it took half the column from what the user had
gone there to read.

## Decision

- **Large on the call's own page only** (the voice channel's, or the
  conversation's). On every other page the stage is a **small window in a
  corner** of the main column, under the header and above the message box.
- It holds **pictures only**: a watched screen, a camera shown large, a video
  played together, the whiteboard. A call with sound alone shows none; the
  voice panel on the left is there for that.
- **Moved** by dragging its header to a corner. A click on its handle goes to
  the next corner, and the arrow keys choose one, so dragging is never needed.
  **Sized** from its inner corner (260 to 720 px), by pointer or keyboard.
  Corner and width are kept on the device.
- Its header has sound on and off, "Show large, on the call's page", and close.
  Volume, viewers and full screen are on the large one.
- **One element for as long as the app runs**: the player is not started again
  between pages, also not between Home and a community, where the layout is
  built anew. Going to or from the large stage does start it again; a video
  played together carries on where it was.
- **The whiteboard is only looked at** in the corner. Starting one opens the
  call's page, as it is started to draw on.
- The four views share one frame (`StageFrame`) instead of a header each.

## Options considered

- **In the left column, above the voice panel.** Covers nothing, but is as
  narrow as the column, too small to read a shared screen, and shortens the
  channel list.
- **A low strip above the page.** The simplest; wastes the room beside the
  picture and still pushes the messages down.
- **A window outside the app**, over other programs. Larger work, and it has to
  be tried in the desktop app's web view first. Deferred.

## Consequences

- A small picture is received at a smaller layer (LiveKit's adaptive stream),
  so watching from another page uses less traffic.
- Watching a stream from a text channel now starts small; one click enlarges.
- YouTube asks for players at least 200 px high: with one, the window is at
  least 358 px wide.
- A new page needs no place of its own for the stage.
- Found on the way: "Voice connected" had too little contrast in the light
  themes, and the LIVE buttons' names lacked the word they show.
