# ADR 0134: Away in calls

- Status: accepted
- Date: 2026-12-24
- Builds on: [ADR 0082](0082-events-form-voice-states-room-way.md) (microphone and sound off, shown to others)

## Context

Someone steps away from their desk with the microphone on: the call hears
their room, and nobody knows whether they are there. Burak chose a personal
setting that turns the microphone off and shows "away", without moving or
disconnecting anyone.

## Decision

**A setting.** Voice settings → "Turn my microphone off when I am away":
never, or after 5, 10 (the default) or 30 minutes.

**Away.** In a call, a sign of the user is speaking (as LiveKit hears it),
holding push-to-talk, or a key, click, pointer move, scroll or touch in the
app. After the chosen minutes without one, and only while the microphone is
on, the app turns it off and marks the user away. It checks every 15
seconds.

**What people see.**
- The others see a moon, in amber, next to the user in the channel list and
  on the call's cards ("Away: microphone off"), instead of the red crossed
  microphone. `away` rides with `muted` and `deafened`: the community
  gateway's `voice_state` and a direct call's `state` take it (a boolean),
  and the presence carries it.
- The user's voice panel says "Your microphone went off after 10 minutes
  away." with "Turn it on", and can be dismissed.

**Coming back.** The next sign of the user ends "away" for the others, but
the microphone stays off: they turn it on themselves, so nothing is sent
by surprise. Any change of the microphone or sound switch also ends it.

## Consequences

- In the desktop app, playing a game without speaking for that long counts
  as away: the app sees no keys or mouse while it is not focused, except
  push-to-talk.
- No AFK channel and nobody is moved.
