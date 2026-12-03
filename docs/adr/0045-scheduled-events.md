# ADR 0045: Scheduled events

- Status: accepted
- Date: 2026-12-04

## Context

Communities gather at set times: a game night in a voice channel, a meetup
in a café. Without a way to plan it, the time gets lost in the chat. An event
needs a title, a time, a place, a way to say "I'll come" and a reminder when
it starts.

## Decision

Burak's choices: 1A, 2A, 3A, 4A, 5A, 6A.

1. **Moderators and the owner plan events (1A)** (`:manage_events`); every
   member sees them. At most 50 open events per community.
2. **In one of the community's voice channels, or somewhere else (2A):** a
   voice channel, or a place written out (up to 100 characters), never both.
   When the event's voice channel is deleted, the event stays without a place.
3. **"Events" at the top of the channel column (3A),** with how many are
   planned, opens them as cards: when, title, place, description, who is
   interested. While one is on, a green "Now" strip above it names it, with
   Join for its voice channel.
4. **"I'm interested" (4A):** the count and names are shown; when the event
   starts, those interested are told on their own topic (`event_started`):
   a desktop notification while the app is in the background, the green strip
   while it is in front.
5. **It starts by itself at its time and ends by itself (5A):** at its end, or
   three hours after it started when it has none (an end earlier than the
   start in the form means the next day; at most a day long). Moderators can
   start it early, end it, change it (a started one keeps its start) and
   delete it. One-off only: repeating events are deferred. A worker checks
   every half minute (`Nosilence.ScheduledEvents.Worker`); an event is
   announced once. Ended events are deleted after a week.
6. **Titles, descriptions and places are stored as written (6A),** like
   channel and community names, so the server can say what starts. They are
   in the data export (events the user created and those they are
   interested in).

## Consequences

- The server knows what a community plans and when, and who is interested.
  Messages stay end-to-end encrypted; an event is not a message.
- Times are stored in UTC and shown in each device's time zone.
- Repeating events (weekly game nights) are deferred (ROADMAP).
