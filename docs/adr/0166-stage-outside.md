# ADR 0166: The small stage outside the app

- Status: accepted
- Date: 2026-12-28
- Builds on: ADR 0163 (small stage), ADR 0008 (desktop shell), ADR 0128
  (YouTube together)

## Context

The small stage ends at the app's edge. Someone who plays a game or works in
another program loses sight of the stream they watch.

What the desktop app's web view (WebView2 159) can do was tried first:

- Document Picture-in-Picture is announced but opens nothing ("no window").
- Picture-in-Picture for a video works, for the bare picture only: no controls
  of ours, no whiteboard.
- `window.open` was refused by the shell. Allowed, it gives an empty window the
  page can reach into. Video plays on there at full rate while the app is
  minimised or in the tray.

## Decision

- **A window over other programs, filled by the page itself.** "Show in a window
  over other programs", in the header of the large and the small stage, moves
  the stage there. The player, the call and its media keys stay in the one page;
  no second client is started.
- **The picture alone** (Burak's choice): no title bar. With the pointer over it,
  or the keyboard on it, the controls lie over the picture: move, sound, back
  into the app, close, and below them mute and deafen.
- **Opened by its button only** (Burak's choice).
- **It comes back into the app** by its button, and when the system closes it.
  With nothing left to show for 1.5 s it closes. The call's page says that the
  stage is outside, with the way back.
- Dragged by its header, sized from its edges; the arrow keys move it and with
  Shift change its size. Place and size are kept on the device. If its screen is
  gone, it opens in the corner of the app's screen.
- **In Chrome and Edge** the same code uses Document Picture-in-Picture, with
  the browser's own bar above. Other browsers do not show the button.
- **YouTube stays in the app**: its player is embedded in our page and checks
  where it is.

## Security

- The shell allows exactly one window, only for `about:blank`, only while none
  is open. Every address is refused, as before.
- The window has the page's origin and content security policy, and no
  permission of its own in the Tauri capabilities.
- Loading the page anew closes the window.

## Options considered

- **A second Tauri window with its own client.** It would need its own
  connection to the call and the media keys a second time.
- **The browser's Picture-in-Picture for a video.** Least work, but without
  controls, the whiteboard and the app's look.

## Consequences

- Games in exclusive full screen draw over every window; borderless ones do not.
- `window.close()` does not close a window of the shell: `close_stage` does.
- The end-to-end scenario "stage outside" covers the browser's window. The
  desktop window was tried with the built app; its rule for addresses has a
  test in Rust.
