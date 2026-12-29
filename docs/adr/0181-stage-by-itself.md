# 0181: The stage goes outside by itself

Date: 2026-12-29

Builds on [ADR 0166](0166-stage-outside.md) (the small stage outside the app).

## Context

The stage goes into its window over other programs by a button only. Someone
who minimises the app to go on with a game loses the stream, and has to open
the app again to press it.

## Decision

- **A setting under Voice and video: "Keep watching when the app is
  minimised".** Off at first, kept on the device.
- With it on, what is on the stage goes to the window when the app is minimised
  or closed to the tray, and comes back into the app with it.
- **A window opened by its button is the user's own**: it stays when the app is
  back.
- **The window that opens by itself does not take the keyboard**, which is in a
  game by then. For the same reason, when something that cannot be outside
  (YouTube) takes the stage, it goes on in the app without bringing the app
  forward.
- Nothing opens for an empty stage, or for YouTube.
- **Desktop app only.** A browser opens such a window after a click only.
- The shell says when the app goes out of sight and when it is back
  (`window-away`). The page's own `visibilitychange` could also mean that
  another window covers the app.

## Consequences

- Games in exclusive full screen still cover the window; the setting says so.
- The end-to-end suite runs in browsers, so it does not cover this. The client's
  part has unit tests. The built app was tried on Windows with a real stream:
  minimised, closed to the tray, brought back, and opened by the button.
