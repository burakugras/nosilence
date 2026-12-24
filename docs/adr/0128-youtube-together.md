# ADR 0128: A YouTube video played together

- Status: accepted
- Date: 2026-12-24
- Follows: [ADR 0127](0127-watch-a-video-together.md) (a video played together, step two)

## Context

The last of the three watch-together steps. The session, the host's
authority and the following work as in ADR 0127; what is new is a player
that is not ours. YouTube's player runs on Google's servers, so opening it
tells Google the viewer's IP address and the video. Burak chose to ask each
person before it loads, with "do not ask again", and to start it from the
voice panel's play button.

## Decision

**Starting.** The play button opens a small menu with "Video file" (ADR
0127) or "YouTube link". The menu reads the usual links: `watch?v=`,
`youtu.be/`, `/shorts/`, `/live/`, `/embed/`, also on m., music. and
youtube-nocookie.com. It reads `t=`/`start=` (90, 90s, 1m30s) as the
starting point. Anything else is refused there. The session's source is
`{kind: "youtube", id, title?}`, and the id must be 11 characters of
YouTube's alphabet.

**Asked first.** Nothing loads from YouTube until the person clicks "Open
YouTube". The card says what opening it means. "Do not ask again on this
device" is kept in local storage and can be undone in Settings → Privacy
("Ask before opening YouTube"). The host is asked too.

**The player without YouTube's script.** The video plays in an iframe from
`www.youtube-nocookie.com` (YouTube's no-cookie player) with
`enablejsapi=1`. We do not load YouTube's script into the app. We send the
frame the same messages that script would send ("listening", then commands
such as `playVideo`, `pauseVideo`, `seekTo`, `setVolume`, `mute`), and we
read its reports (state, time, title). Messages are taken only from that
frame and from that origin. The frame is sandboxed (scripts, its own
origin, presentation) and keeps a strict referrer policy. The desktop CSP
allows only that origin as `frame-src`.

**Host and viewers.** The host's player has YouTube's controls. Its play,
pause, end and any jump of more than 1.5 s are sent at once. The title is
sent once the player knows it, so the header shows it for everyone. A
viewer's player has no controls and takes no clicks; it follows the host
within 1 s as in ADR 0127, at the viewer's stream volume (ADR 0126).
Moving to another page puts up a new player that carries on where the
video was.

## Consequences

- Only what YouTube itself allows plays. Videos whose owners turned off
  embedding show YouTube's own message.
- An advert in a viewer's player can hold it back a while; the next
  message after the advert brings the viewer back to the host.
- E2E 78 serves a fake player at YouTube's address in the test browser, so
  no request reaches Google. It speaks the same protocol. It checks that a
  wrong link is refused, the start time, that nothing loads for B before B
  agrees, the following, the volume and mute, the title, stopping, and
  "do not ask again".
