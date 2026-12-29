# 0186: The voice server or the file store away, and a broken change of keys

Date: 2026-12-29

Builds on [ADR 0185](0185-sturdy-again.md), which left these three open, and
[ADR 0007](0007-voice-e2ee.md) (the call's keys).

## Context

LiveKit and the file store were stopped while people were in a call and in a
chat, and a member of a call sent the others a change of keys that was garbage.

- **LiveKit away:** the panel went on saying "Voice connected" with nobody to
  be heard. After about 45 seconds the call ended without a word.
- **The store away:** what could not be sent stayed in the box, as it should.
  But a picture that could not be opened stayed that way until a reload, and the
  files of a message deleted meanwhile stayed in the store for good: the server
  forgot them although the store had not deleted them.
- **A broken change of keys:** everyone who got it started over, each on their
  own, and the one who sent it stayed. Doing it again ended the call for the
  others. The server cannot read a change, so it could not tell.

## Decision

**Calls.** The client tries for five minutes, every seven seconds or so; that is
how long LiveKit's token is sure to last. After 1.5 seconds the panel says
"Reconnecting…", without the lock. If it gives up, the call ends and a message
says why.

**Files.** A picture or video that did not open is asked for again after 2, 5, 15
and then every 30 seconds while it is shown, unless the store said no (4xx).
What the store did not delete is noted (`storage_leftovers`) and deleted by the
daily clean-up, which runs again in ten minutes while something is left. The
server waits at most five seconds for the store.

**Changes of keys are judged by those who get them.** The server says what a
commit is to do ("add this account"). Each device checks that it does that and
nothing else before taking it over, keeps its keys if not, and tells the server
(`applied`). The next change waits for these answers, at most 1.5 seconds.

- More say no than yes: the change is taken back. Who made it, and those who
  went along with it, start over; the others go on with the keys they have.
- Fewer say no: only they start over.
- The newcomer judges their Welcome: it must lead into the group with the members
  the server knows. If not, they start over.
- Whose changes failed is asked last from then on. Sent away three times in a
  minute, a person waits, as in ADR 0185.

Alternatives:

- *Everyone starts over at the first no.* Simplest, but it hands any member the
  means to interrupt the call for all.
- *The server checks the commits itself.* It would need the group's public state
  and an MLS library on the server. Exact, and nobody could lie, but much more
  code on the side that is not to know anything.

## Consequences

- Members can lie: with only two of them to judge, one who says no sends the
  other away, up to the limit of three a minute. That interrupts a call; it never
  opens one. A moderator can remove them.
- An app older than this does not answer: each change then waits the 1.5 seconds.
- Someone who joins while the store or LiveKit starts up may wait for it, up to
  half a minute in development.
- The scenarios `111-outages` and `112-broken-key-change` cut the connections of
  their own pages only. Stopping the real containers was tried by hand.
