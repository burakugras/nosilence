# ADR 0110: Calls in direct and group conversations

- Status: accepted
- Date: 2026-12-22

## Context

Voice and video lived only in community voice channels: a direct message or a
group could not call at all (round 20, ADR 0109). Burak chose how calls in
conversations should work:

1. **A call that rings, and that others can join later.** Starting one rings
   the conversation's other members; they accept or decline, and while it
   goes on anyone in the conversation can join from its page.
2. **A ringing card on every page**, with the caller's picture and name,
   Accept and Decline, a ring sound, and a system notification when the app
   is in the background. After about 30 seconds it is a missed call.
3. **Voice, camera and screen sharing** from the start, as in voice channels.
4. **A line in the conversation** for each call: who started it and how long
   it lasted, or that nobody answered.

## Decision

### Server

- **`Nosilence.Calls`** keeps every ongoing call in memory, in one process: a
  call lives only while it goes on. For each it knows the conversation's
  members, who is rung, who is in it (their devices, monitored) and each
  person's microphone, sound, screen and whom they watch.
- **Starting or joining** is `POST /api/conversations/:id/call`. It answers
  with a LiveKit token for a room named after the conversation, as a channel's
  room is named after the channel. Only members may call, and only where they
  may write: a block between the two people of a direct conversation stops
  it. In a group, members who blocked the caller are not rung. Declining is
  `POST /api/conversations/:id/call/decline`.
- **The user's own topic** carries the call: `call_ring` and `call_ring_end`
  (missed or not) for the rung, and `call_state` to every member on each
  change. `calls` on join lists the calls going on.
- **Being in the call** is holding its gateway topic, `call:<conversation id>`.
  It also carries the call's MLS messages, exactly as `voice:<channel id>`
  does, so the media keys are made on the devices (ADR 0007). `state` tells
  the others the device's microphone, sound and screen. Leaving the group
  ends one's part at once and changes the key.
- **The end.** When the last person leaves, or nobody connected by the end
  of the ringing, the call ends. The server writes its line, a conversation
  message with a `call` field (`duration_s`, `missed`), with the caller as its
  author. Such a line has no content and is not sealed: the server ran the
  call and already knows who started it and when, so sealing it would hide
  nothing from the server. That would only have been possible if a device
  wrote the line, and a device that closes early writes nothing. The
  database allows unsealed messages only when they are such lines, and they
  cannot be edited.

### Client

- **A call is in a channel or in a conversation** (`Call` is one or the
  other). The voice panel, the stream, the camera and the call's sounds work
  the same for both. One call at a time: joining a conversation's call leaves
  a voice channel, and the other way round.
- **The page header** has a call button: Start a call, or Join the call while
  one goes on. Above the messages, **the call's place** shows its people as
  cards (as a voice room does, ADR 0083), the call's controls for those in it
  (with Leave the call), Ringing… while nobody answered yet, Nobody answered
  once all who were rung declined or missed it and nobody else ever came
  (`call_state` says whether anyone `answered`), and Join the call for others.
- **The ringing card** sits under the page header, top right, on every page.
  Accept joins the call and opens its conversation; Decline (the handset
  turned down) stops the ringing on all the user's devices. The ring sound is
  made like the other sounds (ADR 0020), with no recording: the app's
  signature notes twice, the second time a step higher, repeated every three
  seconds. Do not disturb keeps the sound and the notification quiet; the
  card still shows. Deafened, the ring makes no sound.
- **The call's line** reads "Ayşe started a call · 12 minutes" or "Missed
  call from Ayşe", and "You started a call" or "Nobody answered your call"
  for the caller, in all four languages.

## Consequences

- Calls in conversations are as private as voice channels: the media is
  end-to-end encrypted with keys made on the devices, and the server sees
  only who is in the call and when, as it does for channels.
- A server restart ends the calls going on without their line; the people
  in them see the call drop and can start it again.
- Deferred (ROADMAP): a mark on conversations in the list while their call
  goes on, and the desktop window's own ringing beyond the notification
  (done in [ADR 0129](0129-desktop-ringing.md)).
- Tests: server tests for ringing, declining, joining, state, the line, the
  missed call, membership and blocks; unit tests for the call store, the ring
  sound, do not disturb, the card's Accept and Decline, and the line's
  wording. The `67-calls` e2e scenario covers a direct call end to end: the
  card on another page, Accept, B hearing A through the encryption, the
  lines for both, and a declined call that is missed.
