# 0177: A lobby with its people in the band

Date: 2026-12-28

## Context

The lobby (ADR 0055) said the same thing twice: the busiest room was a card on
top and a row in the list below. Rooms, channels and events were one long list
of lines, while Home and Friends had become cards (ADR 0172, 0173). Ten drafts
were compared (three layouts, seven ideas such as a floor plan and a round
table); the choice was a mix of the ones that show people without taking room.

## Decision

- **The band shows who is in voice.** Its circles have one size (88px) and fill
  any width; each person in a room takes one. People of a room sit together,
  with an empty circle between two rooms while there is room for it. Nobody
  sits behind the community's name or cut by the band's sides; whoever has no
  circle is counted on the last one. The other circles step back while someone
  is there. With nobody, it is the calm pattern, one circle breathing.
- **Speaking shows only in one's own call.** Who is speaking stays inside the
  LiveKit room and is not sent to the community. The band does not
  change that: elsewhere people sit still.
- **The band is for the eye and the mouse.** The rooms' cards below say the
  same in words, so its links are left out of the tab order and hidden from
  screen readers.
- **Rooms and channels are cards.** A room: who is there or its empty seats,
  Join or Leave. A channel: what waits and its newest message, opened on this
  device with the calls Home already makes, kept in memory only and forgotten
  when the user is no longer in the community. Six of each, then "Show all";
  rooms with people and channels with something new are among the six.
- **What is planned** is beside the channels, with the star, or Join for an
  event that is on in a voice channel.

## Consequences

- No change on the server.
- Opening a lobby asks for the newest messages of up to six channels (24 with
  all shown).
- "I'm here", to say one would talk before entering a room, needs the server
  and comes on its own.
