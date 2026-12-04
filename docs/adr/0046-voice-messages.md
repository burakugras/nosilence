# ADR 0046: Voice messages

- Status: accepted
- Date: 2026-12-04

## Context

A voice chat app should let people say something without a call: a short
recording sent like a message. It has to stay end-to-end encrypted like
every other file (ADR 0027) and sound like the user does in calls.

## Decision

Burak's choices: 1A, 2 (three minutes, not five), 3A, 4A, 5A, 6A.

1. **A click on the microphone in the composer starts recording (1A).** The
   composer gives its place to a strip: a red dot, the time out of 3:00, the
   level, a bin to cancel and Stop. Escape cancels.
2. **At most three minutes (Burak);** at three minutes it stops by itself.
   Opus at 32 kbit/s: about 720 KB at the most.
3. **Listen before sending (3A):** after Stop, the recording plays in the same
   place, with the bin to delete it and Send.
4. **A player of our own (4A):** play and pause, the waveform (a click, or the
   arrow keys by five seconds, moves in it), the time and the speed (1×,
   1.5×, 2×). One plays at a time. The waveform (48 levels) and the length are
   measured on the sender's device while recording and travel inside the
   sealed message with the file's key, so the server learns nothing about the
   sound but its encrypted size. The sound is downloaded on the first play.
5. **Everywhere messages are written (5A):** channels, voice channel chats,
   direct and group conversations, threads. A voice message is an encrypted
   file (`audio/webm` with Opus, or Ogg or MP4 where WebM cannot be recorded)
   whose meta has `duration` and `peaks`; any other sound file stays a file
   to download. Forwarding keeps it a voice message; a reply or a pin to one
   says "Voice message".
6. **The microphone of the voice settings (6A),** with their noise
   suppression: the browser's for Standard, RNNoise on the device for Strong.

## Consequences

- No server change: the server stores an encrypted file and a sealed message.
- Recording counts against the user's storage like any file.
- The player shows the length the sender measured: WebM from MediaRecorder
  carries none of its own.
