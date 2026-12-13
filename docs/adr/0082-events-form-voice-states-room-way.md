# ADR 0082: The event form, who is muted, and the way back to the room

- Status: accepted
- Date: 2026-12-13

## Context

Burak asked for four things:

1. A nicer form for a new event. It was a plain column of fields with radio
   buttons for where.
2. The red "Delete community" box in Overview reached the dialog's right edge
   while everything above it ended earlier, so it looked shifted right.
3. In a voice room, who has the microphone or the sound off. This state
   stayed on each person's own device; nobody else could see it.
4. A quick way back to the room while talking. From Home, nothing led there:
   "Voice connected" only showed a bubble, and the connected channel in the
   channel list did nothing.

## Decision

1. The form has four parts under small titles: What, Where, When, Details.
   Where is two choice cards (a voice channel, or somewhere else) with the
   channel list or the place under them. Under the times, a line says the
   chosen time as the events list will ("Today 16:00–23:30") and what happens
   without an end.
2. A danger box is at most 560px wide, as wide as the colour cards above it.
3. The call sends its microphone and sound state over the community's live
   connection, like a shared screen (ADR 0026). The server keeps it in the
   presence only while the user is in a voice channel, and resets it on
   joining or leaving. A crossed-out microphone or headphones shows after the
   name in the channel list, and in the corner of the person's card at the
   room table and in the members column. Sound off shows alone: it means the
   microphone is off too.
4. Clicking "Voice connected" opens the room from any page; on the room page
   it still opens the bubble. Clicking the connected voice channel in the
   channel list opens the room too.

## Consequences

- A server test covers the state: refused outside a call, shown in the
  presence, reset on leaving.
- Unit tests cover the icons in the channel list and the presence fields.
- e2e `60-voice-states`: the panel opens the room; the others see the
  microphone and the sound off, and the icons go when they are back on; the
  connected channel opens the room. `28-events` now clicks the choice card.
