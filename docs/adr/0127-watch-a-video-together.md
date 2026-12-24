# ADR 0127: Watching a video together

- Status: accepted
- Date: 2026-12-24
- Follows: [ADR 0126](0126-stream-sound.md) (the shared screen's sound, step one)

## Context

The second watch-together step. A shared screen (ADR 0126) depends on the
sharer's connection, and nobody but the sharer can rely on its picture.
Here everyone plays the video on their own device, and only small
"play, pause, position" messages travel. Attachments are limited to 25 MB
and sealed as one piece (ADR 0027), so a film cannot come from the store.
Burak chose two sources: each person's own copy, and a video already sent
in a chat. The person who starts it controls it. When they leave, it ends.

## Decision

**Sources.**
- **Own copy.** The host picks a video on their device; nothing is
  uploaded. The others see "<host> plays <file> (<length>)" and choose
  their own copy. A copy counts as the same video when it has the same
  size, or the same length within 1.5 s (another encoding of the same
  film). Otherwise it is refused with both lengths shown.
- **A sent video.** A video attachment shows "Watch together in the call"
  while the user is in a call. Its download link and key travel in the
  session, so the others open it with "Watch along". The link lasts an
  hour (ADR 0027).

**Messages.** Sessions travel as data messages of the call on the topic
`nosilence.watch`, encrypted with the call's MLS keys like sound effects
(ADR 0052). A session holds an id, the host's identity and name, the source,
whether it plays, the position and the start time. The host sends it at the
start, on every play, pause, seek and end, every 5 s for late joiners, and
when someone joins. The end is a message of its own.

**Only the host speaks.** A session is taken only from the participant it
names as host; LiveKit authenticates who sent a data message. A session
ends at the host's end message, when the host leaves the call, after 16 s
without a word from them, or when the call ends. If two people start at
once, the earlier start wins and the other host's session is dropped. While
someone plays, nobody else can start one.

**Following.** A viewer's player has no controls of its own. On every
message it works out the host's position (the sent position plus the time
since, while playing). Further than 1 s away, it jumps there, and it plays
or pauses with the host. Should the browser refuse to play without a click,
a "Play along" button appears. Viewers use the stream volume and sound
button (ADR 0126); deafening silences the video. The host has the usual
video controls.

**Where.** The video takes the place of a watched screen, over the main
column, with the same resize bar and full screen. A viewer can hide it
("Hide the video") and show it again from the voice panel's play button;
watching a screen hides it meanwhile. The host's video stays shown, so
the host cannot watch a screen while playing. Moving to another page puts up a
new player; the host's carries on where the video was and says nothing
until it gets there, so nobody is sent back. The play button picks a file
to play when nothing plays, and shows the video when something does.

## Consequences

- No server change: the server sees neither the session nor the files.
- WebM files recorded in a browser often do not state their length. The
  length is found by asking the player for a far position.
- E2E 77: A plays a file. B's different video is refused, then B's copy
  follows A's pause, seek and play. A changes page without sending
  anyone back. B hides and shows the video, A stops
  it. Then a sent video is played for the call, B cannot start a second
  one, and A leaving ends it.
- Step three, a YouTube video played together: [ADR 0128](0128-youtube-together.md).
