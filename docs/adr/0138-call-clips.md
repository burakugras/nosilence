# ADR 0138: Clips: the call's last 30 seconds as a file

- Status: accepted
- Date: 2026-12-25
- Builds on: [ADR 0133](0133-call-whiteboard.md) (data messages in a call)

## Context

A funny moment in a call is gone once it is said. Of three ways to keep one
(the sound only, the sound and the watched stream, the whole screen in the
desktop app), Burak chose the sound only: the last 30 seconds, kept as a
file on the device, with the others in the call told.

## Decision

- **What is kept.** While the user is in a call, an audio worklet on their
  device mixes to one channel what they hear, as they hear it (each person
  at the volume they chose, nobody while deafened, the stream they watch at
  the stream volume), and their own microphone as it is sent. The last 30
  seconds stay in memory (a ring of samples at the device's rate). Nothing
  is written anywhere, and the memory is dropped when the call ends.
- **Saving.** The scissors button by the voice panel's leave button, or
  Ctrl+Shift+S while the app is in front, writes what is kept (up to 30
  seconds; less early in a call) as a mono 16-bit WAV at 24 kHz (about
  1.4 MB) named `Clip 2026-12-25 21.30.wav`, and downloads it. A loud mix
  is brought under clipping first.
- **The others are told.** Saving sends an encrypted data message of the
  call (topic `nosilence.clip`); everyone else sees "<name> saved the last
  30 seconds of the call" and hears a short sound. Burak chose this: the
  clip holds their voices.
- **Where it shows.** In channel and conversation calls; the help lists it
  (37 features now) and so do the shortcuts.

The worklet is a file of the app (`voice/clipTap.worklet.js`), not a blob:
the desktop app's content policy allows scripts only from the app.

## Consequences

- No server change; the server never hears a call, and still does not.
- A second audio context runs during every call (a mixer and a small
  worklet), about 5 MB of memory for the ring at 48 kHz.
- A changed app could save without telling; the notice is a courtesy of
  the app, not a guarantee, as anyone can record their own speakers.
- Sending a clip to the chat was not chosen; it can be added like the
  whiteboard's picture.
