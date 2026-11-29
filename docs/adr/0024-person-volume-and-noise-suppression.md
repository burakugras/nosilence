# ADR 0024: Person volume and noise suppression

- Status: accepted
- Date: 2026-11-29

## Context

Burak asked for each person's volume and for noise suppression in calls. Two choices:
how the volume is set and kept, and how strong the noise suppression can be without
sending sound anywhere (calls are end-to-end encrypted, ADR 0007).

## Decision

**Person volume (2a).** A click on someone's line in a voice channel opens a card with
their volume, 0 to 200 % (a mark at 100 %), "Mute for me" and "Reset to 100%". It is
kept on this device, per person (`nosilence.person-audio`); nobody is told, and the
values are forgotten once back at 100 % and not muted. A small crossed speaker on the
line shows whom the user muted. The user's own line opens nothing.

Volumes above 100 % need Web Audio, so the room plays others through LiveKit's
`webAudioMix` (one gain per person); the chosen speaker is set on that mix once the
call is connected. A person muted for the user, like everyone while deafened, is not
received at all (the server stops sending their audio), not just silenced.

**Noise suppression (2B).** Three levels in the voice settings, per device:

- Off: the microphone as it is.
- Standard (default, as before): the browser's own suppression.
- Strong: RNNoise, a small neural network, in an audio worklet on this device
  (`@sapphi-red/web-noise-suppressor`, MIT, with RNNoise, BSD-3-Clause). The browser's
  suppression is off then: one cleaner, not two. The sound is cleaned before it is
  encrypted and sent; nothing leaves the device for it. It runs in its own 48 kHz
  audio context, the only rate RNNoise works at, as a LiveKit track processor, so
  LiveKit rebuilds it when the microphone changes and mute still works. Strong is
  shown only where audio worklets exist; if it cannot start, the call uses Standard
  and the settings say so. Changing the level during a call opens the microphone
  again with the new processing.

The settings' microphone test runs the same processing, so its meter shows what a
call would send. Not used: LiveKit's Krisp filter, which needs LiveKit's paid cloud.

**Measured** (Chrome, fake microphone): fan-like noise at -29 dBFS is 21 dB quieter
through RNNoise, speech passes unchanged (+0.2 dB); in a call the other side receives
that noise about 43 dB lower with Strong than with Off. 200 % doubles the level,
"Mute for me" stops it. Under the desktop app's Content-Security-Policy the worklet
and its WebAssembly load and run (26.6 dB reduction, no violation).

## Consequences

- `voice/peopleAudio.ts`, `voice/PersonAudioCard.tsx`, `voice/noiseFilter.ts`;
  `noise` in the voice settings; `CallAudio` replaces LiveKit's `RoomAudioRenderer`.
- The filter's worklet and WebAssembly (about 150 kB each, SIMD or not) are loaded
  only when Strong is used.
- Very loud broadband noise (around -15 dBFS) passes RNNoise largely unchanged; it is
  made for everyday noise levels.
