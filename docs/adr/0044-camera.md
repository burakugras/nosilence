# ADR 0044: Camera in voice calls

- Status: accepted
- Date: 2026-12-03

## Context

Voice channels carry voice (ADR 0007) and shared screens (ADR 0026). People
also want to see each other. A camera is one more video track in the same
LiveKit room, encrypted with the same MLS-derived keys, so the server and
LiveKit still see only ciphertext. What needs deciding is where video shows,
who receives it, at what quality and who may send it.

## Decision

Burak's choices: 1A, 2A, 3A, 4A, 5A.

1. **Video on the call cards, large on a click (1A).** A camera that is on
   replaces the person's avatar on their card in the right column (the call
   tab). A click shows it large above the chat, where a watched screen goes
   (ADR 0026), with the same bar to share the column, a full-screen button
   and Close. A watched screen and a large video take turns: choosing one
   closes the other.
2. **Sent to everyone in the call, received only where shown (2A).** No
   "watch" step: the cards show it at once. Adaptive stream downloads a video
   only while its element is visible, at the size it is shown; dynacast stops
   a layer nobody receives, so a camera nobody looks at costs almost nothing.
3. **Simulcast in three layers, at most 720p at 30 frames (3A):** 180p, 360p
   and 720p. A card receives the smallest; the large view the layer that fits
   its size.
4. **A Camera button in the voice panel (4A).** Camera and Screen now sit on
   a row of their own under "Voice connected", named, so the status no longer
   gets cut. The voice settings ("Voice and video") choose the camera and
   preview it on request. The user sees their own video mirrored, as in a
   mirror; others see it as it is.
5. **Anyone in the call may turn their camera on (5A).** A timed-out member
   cannot join voice at all (ADR 0034), so no separate rule is needed; the
   LiveKit token keeps allowing every source.

Also fixed: the camera is always off when a call starts; camera and screen can
be on together; video is encrypted end to end like the voice.

## Consequences

- No new server state: whose camera is on comes from LiveKit itself, so the
  channel list outside the call does not show it.
- Background blur was deferred here: it runs a model on every frame of the
  sender's device. Done in ADR 0171.
- More people with cameras on means more upload for each sender only while
  someone looks; downloads stay small because cards take the smallest layer.
