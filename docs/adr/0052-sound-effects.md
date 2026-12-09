# ADR 0052: Sound effects in calls

- Status: accepted (both parts done: the built-in set; community sounds)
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
   dun. After trying them (Burak), synthesis did not sound real enough, so
   seven are now short recordings in the public domain (CC0), found on
   Wikimedia Commons and OpenGameArt: Ta-da, Ba dum tss, Applause, Boing,
   Ding, Crickets and Whoosh. Each is cut (the start and its natural end
   kept), mixed to mono at 24 kHz and levelled like community sounds; 700 KB
   together, shipped with the app in `client/src/soundboard/sounds/` and
   fetched the first time each plays. Air horn, Sad trombone and Dun dun
   dun had no such recording and stay synthesised. Sources:
   THIRD-PARTY-NOTICES.md. "Royalty-free" licences such as Pixabay's were
   ruled out: they forbid passing the sounds on alone, which an open-source
   repository does.
   **Community sounds (part 2).** The owner and moderators add up to 24
   sounds in the community settings (Sounds), each with a name and an
   emoji. Like the community's emoji (ADR 0038), the app makes the sound
   again before it leaves the device: decoded, mixed to mono, resampled to
   24 kHz, cut to start at the first sound and last 5 s at most, brought
   to an even loudness (never past 0.89 of full scale), and written as a
   16-bit WAV. Nothing else the file carried goes along. It is encrypted
   with a new key and put in the store through a signed link; its name,
   emoji and key are sealed with the community's key
   (`community_sounds`, `/api/communities/:id/sounds`; 256 KB at most). In
   a call it is `"c:" + id`. Each device loads the list and decodes the
   sounds when the call starts; a sound added since is found by loading the
   list again (at most every 10 s). They show under "This community" in the
   grid; there is no renaming (delete and add again).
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
