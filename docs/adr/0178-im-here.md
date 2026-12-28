# 0178: "I'm here": up for a talk before anyone sits in a room

Date: 2026-12-28

## Context

An empty voice room stays empty: nobody wants to be the first to sit in it and
wait. The lobby (ADR 0177) shows who is talking, not who would like to.

## Decision

- **One button in the lobby says it.** A strip above the voice rooms shows who
  is up for a talk; the channel list's Lobby row counts them, so it is seen
  from any channel. When two are here, the strip suggests a room (an empty one
  first, else the calmest with a seat) and "Go together" takes them there.
- **It lives in the presence, nowhere else.** The entry carries `ready_until`,
  the time it ends by itself: an hour (`NosilenceWeb.Gateway.Ready`,
  `minutes`). Nothing is stored or logged, and it goes with the connection.
  The app holds the community's connection open meanwhile, as a call does, and
  after a reconnect says it again with the time that was left; the server never
  gives more than the hour.
- **One per person.** The connection that said it last holds it; any of the
  user's devices can end it. The server tells the user's own topic which one
  ended (`ready_ended`, named by its time), so a late word about an older one
  does no harm. In the app it is said in one community at a time.
- **It ends when talking starts**, in any call, and when turning invisible.
  Someone invisible cannot say it (it would show them), nor someone timed out.
- **Nobody is moved.** "Go together" and "Call to my room" take the presser
  into the room, or start from it, and send the others an invitation
  (`voice_invite`) on their own topic: a card on any page with Join and Not
  now. Only those who said "I'm here" get one, at most as many as the room has
  seats, longest waiting first. People blocked either way are left out and the
  caller is not told. Three calls a minute (`voice_invite`), ten times a minute
  for saying it (`ready`).
- **Someone waiting hears when another comes**: a card, a sound, and a
  notification while the app is in the background. Do not disturb keeps the
  last two quiet.

## Alternatives

- **A table in the database**: survives a restart, but is a record of when
  people were free, which nobody needs.
- **Moving the others into the room at once**: opens a microphone without
  asking.

## Consequences

- Reloading or closing the app ends it.
- A card goes after two minutes, or once it was answered on another device.
