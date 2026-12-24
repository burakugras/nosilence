# ADR 0026: Screen sharing

- Status: accepted
- Date: 2026-11-30

## Context

Burak asked for screen sharing in voice channels. Calls are end-to-end encrypted with
MLS keys handed to LiveKit (ADR 0007); the same keys encrypt video. Three choices: what
can be shared, whether others receive it at once, and its quality.

## Decision

**What (1A).** A screen, a window or a browser tab, without its sound; the camera comes
later. The share button sits in the voice panel next to Leave once the call is
encrypted; one click goes straight to the browser's (or the system's) own picker of
what to share, at the last quality (Burak after testing). Its "Stop sharing" bar ends
the share as well. While live, the share button becomes a red "LIVE" pill; it opens
the stream's small panel: the quality, changed at once without stopping the share (the
capture's size and rate, the encoder's bitrate and the content hint are adjusted in
place, so viewers stay connected), who watches, and "Stop sharing".

**The voice panel (Burak after testing: less clutter).** Two lines only: "Voice
connected", then the channel and, in push-to-talk, its keys as a small key cap that
turns green while held. Being live shows as the pill, not as more text.

**Watching (2B).** Someone sharing shows "LIVE" next to their name in the voice channel,
for the whole community (a presence field, `screen_sharing`, set only while in voice
and cleared when leaving it). For those in the same call, "LIVE" is a button: the
screen opens at the top of the page's main column with the sharer's name, the viewers,
full screen and "Stop watching", and the channel stays below it, so watchers keep
reading and writing (Burak after testing). A bar between them is dragged to share the
column (25 % to 80 %, 55 % at first, kept on the device); a reader at the end of the
messages stays at the end when the list gets shorter. Outside the call, "LIVE" joins the channel and then opens the stream.
Video reaches only those who watch: LiveKit's adaptive stream sends video only to an
attached, visible player, and dynacast stops the sharer's encoder while nobody watches
(measured: 0 bit/s before watching).

**The call's people (Burak after testing).** While the user is in a call in a
community, its right column gets two tabs, "Members" and the voice channel ("General ·
2"); joining switches to the latter. It shows the people in the call as cards, one
under another at the column's width (a voice channel holds at most eight): a large
picture, name, a green frame for who speaks, "LIVE" on the picture of who shares, with
"Watch stream" right on the card, and the crossed speaker of "Mute for me". A click on
someone else's card opens their volume (ADR 0024).

**Viewers and sounds (Burak after testing).** Each viewer's presence says whose screen
they watch (`watching`, only while in voice), so a sharer's card shows how many watch
and who ("Watching: Ayşe, Cem", or "No one is watching yet"), and the stream's header
shows the count with the names. A stream starting and ending sounds for everyone in
the call (a window opening and closing, in the sounds' E-G-C signature, ADR 0020); the
sharer hears a soft glint when someone starts watching. Changes count from the first
presence list on, so joining a channel with a stream already on makes no sound.

**Quality (3B).** In the live pill's panel (and in the voice settings), remembered: smooth
720p at 30 frames a second (default,
2.5 Mbit/s at most), smooth 1080p at 30 (4.5 Mbit/s), or sharp 1080p at 5 frames a
second for text and code (1.5 Mbit/s, the "detail" content hint). One layer, no
simulcast.

**Measured** (Chrome, two accounts): the share is published at the chosen size and
rate, received and decrypted at the same size (1280×720, and 1920×1080 at 5 frames);
the view covers the main column exactly; stopping closes it for the watcher and takes
"LIVE" away.

## Consequences

- `CommunityChannel` handles `screen_share`; presence metas carry `screen_sharing`.
- Client: `voice/screenShare.ts` (state), `voice/StreamView.tsx` (portalled to the
  top of the page's main column), `voice/VoiceCards.tsx`, `ScreenShare` in `VoiceRoom`;
  `adaptiveStream` and `dynacast` on the room; `shareQuality` in the voice settings.
- What is watched is cleared when a call starts or ends, not when the call's effects
  are taken down (React may do that while the call goes on).
- The desktop app uses WebView2's screen picker (tried by Burak on 0.1.20: sharing, watching, live quality).
- Not yet: the camera (deferred, Burak 2026-11-30), watching one's own share.
- The shared screen's sound: [ADR 0126](0126-stream-sound.md) (2026-12-24).
