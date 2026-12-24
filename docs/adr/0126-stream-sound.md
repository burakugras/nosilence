# ADR 0126: The shared screen's sound

- Status: accepted
- Date: 2026-12-24
- Amends: [ADR 0026](0026-screen-sharing.md) (screen sharing, until now without sound)

## Context

Burak's fifth idea is watching together in a voice channel. He chose three
ways, built one after the other: the shared screen's sound (this ADR), a
video file played in sync, and a YouTube video played in sync. Sharing a
screen or a tab with its sound is the simplest of the three, and it works
for anything: a film, a video site, a game.

## Decision

**Sharing.** The screen share asks the browser for the sound as well. The
browser's picker decides what is sent: "Share audio" for a tab, "Share
system audio" for the whole screen. The person can untick it. The sound is
captured as it is: no echo cancellation, no noise suppression and no gain
control, since those are for voices. `restrictOwnAudio` keeps this app's
own sound out of the capture, so the others do not hear the call back as
an echo. Chromium supports it; elsewhere the option is ignored.

**Sent like music.** The sound uses LiveKit's music preset in stereo, with
DTX (silence skipping) and RED (speech redundancy) off. It is encrypted
like the rest of the call (ADR 0007).

**Heard only while watching.** Only the stream being watched has its sound
received. The other streams' sound publications are unsubscribed, so
someone in the call who does not watch hears nothing of a stream and gets
none of its data. Stopping watching unsubscribes the sound again.

**Its own volume.** The stream header has a sound button and a slider
(0-100 %), kept in the voice settings (`streamVolume`, `streamMuted`) for
the next stream. The person's voice volume (ADR 0024) does not apply to
their stream, and the stream's volume does not apply to their voice.
Deafening silences the stream too. At 0 % the button brings the sound back
at 100 %. Moving the slider turns a muted sound back on.

**The sharer knows.** The LIVE menu says "The sound is shared too" or, when
nothing was ticked in the picker, how to share it next time.

## Consequences

- A share with sound costs about 128 kbit/s more for each viewer, and
  nothing for those who do not watch.
- In the desktop app WebView2's picker offers the system sound for a whole
  screen. A single window's sound depends on the WebView2 version.
- E2E: scenario 07 checks that the sound is received while watching, at
  the chosen volume, off and on, and not received after stopping watching.
  Chrome's fake screen capture brings a sound track, so this runs headless.
