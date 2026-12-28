# 0175: A message is counted once

Date: 2026-12-28

## Context

A channel's badge starts from a count the server gives and grows with live
events. The two come over different ways, in either order. A message written
while a community loads could be in both: the badge said 2 for one message. Or
it could be lost: the event came first, and then an answer from before the
message put the old count back. An end-to-end scenario failed now and then
because of the first, and its picture showed the 2.

The rail and the pinned channels ask again when an event overtakes a load,
which covers the second case, but not the first.

## Decision

- Messages have a number that grows as they are written (`seq`). With each
  count the server gives the number of the newest message in it: `unread_to`
  and `mentions_to`. Count and number come from the same query, so no message
  falls between them.
- `notify`, which the rail and the pins listen to, carries the message's `seq`.
- **An event with a number the count has reached adds nothing.** The same rule
  holds for a community's channels, the rail and the pinned channels.
- Events that come while a community loads are kept until the answer is here;
  the ones it does not have are added to it.
- The community on screen counts its own channels and tells the rail the sum,
  so the rail does not add that community's messages as well.

The list of conversations is always asked for again and never counts by
itself, so it needs none of this.

## Options considered

- **Ask again after every event during a load**: more requests, and a message
  that arrives just after the answer is still counted twice.
- **Compare times instead of numbers**: two messages can have the same time,
  and clocks differ.

## Consequences

- Nothing new is told: the numbers already come with every message.
- Two messages written in the same instant may be saved in the other order. A
  count made between the two could then leave one out until the next load.
- The scenario "badge count" holds back the event, then the answer, and fails
  on the code before this change in both cases.
