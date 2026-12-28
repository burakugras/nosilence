# ADR 0170: The notice of a clip reaches everyone

- Status: accepted
- Date: 2026-12-28
- Builds on: ADR 0138 (clips), ADR 0169 (lost messages in a call)

## Context

Saving a clip tells the others in the call, because it holds their voices
(ADR 0138). The notice was one data message, and ADR 0169 showed that such a
message can be lost when the call's key changes. Then someone's voice was
saved and they never heard of it.

## Decision

- Each clip's notice has an id, and each device answers it (`heard`).
- Who has not answered is told again every 2 seconds, for a minute. Only they
  get it, and someone who dropped out for a moment gets it once back.
- A device shows a clip once, however often it is told.

## Options considered

- **Repeat the notice a few times without answers**: simpler, but a device
  behind for longer still misses it, and everyone gets messages for nothing.
- **Tell it through our server**: reliable, but the server would learn who
  saves clips.

## Consequences

- Usually one message and one short answer from each person; no server change.
- Who saves a clip and leaves the call at once stops telling: someone who had
  not answered by then is not told. It stays a courtesy of the app, not a
  guarantee (ADR 0138).
- Sound effects still go out once; one that comes late would be out of place.
- The scenario "clips" makes B lose the first notice.
- Found on the way: when the friends list or the conversations were loaded
  twice in a row and answered in the other order, the older answer won, and a
  count could stay wrong until the next change. The newer one now stays.
