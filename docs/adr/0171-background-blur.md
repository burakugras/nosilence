# 0171: A blurred background for the camera

Date: 2026-12-28

## Context

ADR 0044 left this out because a model runs on every frame of the sender's
device. Measured first (Edge, i5-11600K, RTX 3070, 720p at 30):

| | Pictures a second | Processor |
|---|---|---|
| No blur | 29.6 | 26% of one core |
| Blur on the graphics card | 29 (1.3 ms a picture) | 93% of one core |
| The same, processor slowed 4 times | 29 (6.8 ms a picture) | |
| Blur without a graphics card | 8 | 7 to 8 cores |

So it is fine with a graphics card and useless without one. Weak built-in
graphics were not measured.

## Decision

- One setting, off by default, kept on the device: "Blur my background", in
  the voice and video settings (the preview shows it) and as a button on the
  user's own large camera in a call. One strength, strong enough that things
  in the room are not made out. (Burak chose both.)
- `@livekit/track-processors` with MediaPipe's selfie model, on the sender's
  device, before the video is encrypted.
- **The call never holds the unblurred picture.** The app opens the camera,
  blurs it, and gives LiveKit only the result as its own track. Changing the
  camera or the blur replaces that track.
- **It fails closed.** If the blur cannot start, the camera stays off and the
  app says why. If it cannot start during a call, the picture stays as it was
  and the setting goes back to off.
- The library shows the first picture unblurred (measured), to have something
  at once. We leave that picture out.
- The model and the WebAssembly are files of the app. By default the library
  loads them from public CDNs, which would tell others of a call.
- Without a graphics card it cannot be turned on, and the settings say so. If
  a picture takes over 40 ms on average, the app says once that it is hard
  work for the device.

## Options considered

- **LiveKit's own way (a processor on its camera track)**: less code, but
  LiveKit then holds the camera's own picture, and drops the processor when
  the track is stopped or restarted: a way for the room to be seen.
- **The browser's own blur** (`backgroundBlur` constraint): free, but it is
  there only with some cameras and drivers.
- **Pictures as a background, or several strengths**: more to choose from;
  can come later on the same base.

## Consequences

- About 10 MB more in the app, loaded only when the blur is first used.
- The edge of hair and fast hands is not exact: something close to the user
  can be seen for a moment. It is a blur, not a promise of secrecy.
- When the user turns it on during a call, the picture stays unblurred for the
  moment it takes to start.
- The scenario "background blur" measures every picture given to WebRTC, from
  the first one on. Its browsers have no graphics card, so a development build
  can be told to blur anyway.
