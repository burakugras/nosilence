# 0179: What a trial on a laptop found

Date: 2026-12-29

## Context

The app was tried on a second computer, a 1366 x 768 laptop, with two people in
a room. Most of what was wrong shows only on a small screen, or only when two
features meet.

## Decision

- **A laptop's screen gets a closer layout.** `data-laptop` on `<html>` is set
  by the screen (at most 900 px high), not the window: text one step smaller,
  a lower header, no line about what Enter does. The four text sizes stay, each
  a step smaller. The message box stops growing at three lines in a short
  window.
- **The stage's controls come with the pointer** (ADR 0103, 0163). Large, they
  lie over the picture's upper edge; small, they stand above the window. A
  video played together shows no title. YouTube's player may not be covered and
  has controls along every edge, so there they stand beside it. Touched
  screens keep the header. The whiteboard keeps it too: it is drawn on.
- **Closing full screen only leaves full screen.** The host of a YouTube video
  has YouTube's own full-screen button and not ours: with both, YouTube's no
  longer left it.
- **Two messages stay in sight** under whatever is on the stage.
- **A room's header line names what is on and out of sight**: screens shared
  while the cards are folded, a video or whiteboard the user hid.
- **The Together button closes too.** The host gets "Stop the video for
  everyone" in its menu; for the others, and for the board, it shows and hides.
- **An edit ends with Escape wherever the focus is, and with a click
  elsewhere.** What was changed is kept until the app restarts and is there
  when the message is edited again.
- **Saved messages and members change places**: members is last, beside its
  column.

Three were plain faults:

- "Invite people" showed the link made earlier in the session even after it was
  revoked. It now asks the server whether that link still works.
- Dialogs open in the page's body. The events dialog was inside the channel
  list, whose edges fade when it scrolls (ADR 0088): the fade cut it off.
- Sliders had a text field's padding and stopped short of their ends.

## Alternatives

- **A media query on the window's height**: the text would change size while a
  window on a large screen is resized.
- **YouTube's full-screen button off (`fs=0`), ours only**: the player's own
  button is where people look for it.
- **Asking before an edit with changes is left**: a question for every click
  beside the box; keeping the words needs none.
