# ADR 0052: Sound effects in calls

- Status: accepted (part 1 of 2: the built-in set; community uploads follow)
- Date: 2026-12-09

## Context

A voice call is more fun with a drum roll or applause at the right moment.
Such sounds must not undo what calls promise: the server should not learn
what is played, a listener should stay in control of what they hear, and
one person should not be able to drown out the rest.

## Decision

Burak's choices: 1A, 2A, 3A, 4A.

1. **A message, not audio (1A).** Playing an effect sends a short message to
   the call (`{"v":1,"sound":"tada"}`, LiveKit data topic
   `nosilence.sound`), and every device plays the sound itself. The room now
   uses LiveKit's `encryption` option instead of the older `e2ee`, which also
   encrypts data messages with the same MLS keys (ADR 0007): the media
   server sees that something was sent, not what. Effects sound clean (no
   noise filter or codec in the way), play while the sender's microphone is
   off, and each listener chooses their own volume.
2. **The built-in set (2A, part 1).** Ten effects synthesised with the Web
   Audio API like the interaction sounds (ADR 0020): Ta-da, Ba dum tss,
   Applause, Air horn, Sad trombone, Boing, Ding, Crickets, Whoosh, Dun dun
   dun. No recordings, so nothing to license or download. Part 2 lets the
   owner and moderators upload short sounds for their community.
3. **Limits (3A).** No server sees the messages, so the listener keeps the
   limits: one effect from a person every three seconds (with half a second
   of slack), at most two heard at once, nothing from people the user
   blocked. The sender's grid waits three seconds too. Settings → Notifications
   → Sounds has "Sound effects others play in calls" and a volume; the grid
   has "Hear them". Deafened, nothing plays. The owner can turn effects off
   for the community (`communities.sound_effects`, `PATCH
   /api/communities/:id`); the voice token says whether they are on, and
   `sound_effects_changed` on the user topic changes it during a call. Someone
   timed out is already out of the call (ADR 0034).
4. **Where (4A).** A note button beside Camera and Screen in the voice panel
   opens a grid of emoji and names. The effect's emoji pops up on the
   player's card with a ripple for a moment, so people see who played it.

## Consequences

- A modified app could ignore the limits when sending; every other listener
  still drops what is over them.
- The media server can see when data messages are sent and how large they
  are, as it sees when someone speaks.
- Unknown effects (a newer app's, or a community's sound this device does not
  have yet) are ignored, so older apps keep working.
