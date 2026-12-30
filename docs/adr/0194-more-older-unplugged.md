# 0194: More of everything, older versions, unplugged

Date: 2026-12-30

## Context

The seventh round of looking for weak places asked what happens when there is
more of everything, when the app and the server are not of the same version, and
what a computer does in the middle of a call. Each was tried on the running app
or server before anything was changed. It found:

- **Two lists asked the database more the longer they were.** Saved messages took
  about 8 queries each (98 for 12), and conversations about 3 each. The second is
  loaded again after every direct message.
- **A microphone pulled out during a call.** LiveKit goes on with another one if
  there is one. If there was none, it muted the user without a word: the app
  showed them as not muted, and plugging the microphone in again changed nothing.
  A call that began without a microphone never got one either.
- **A newer app with an older server** would have signed the user out on this
  device and forgotten its keys, because the ticket did not say whose it is
  (ADR 0193).
- **"Away" could end as it began.** A level still reported from before the
  microphone went off counted as a sign of the user, and the others saw them as
  muted only. A trial that failed once under load showed it.

Tried and sound: all other GET routes ask the same number of queries for 2 or 12
of everything; a community with 1000 members and 200 channels opens and takes
typing; what 0.1.54 sends and expects is still served; an app stopped for 45
seconds in a call, as by a computer asleep, is heard again within three seconds
of waking.

## Decision

- **Lists ask for each kind of thing once.** Who may read or write is decided by
  the same rules as before, for all the rows together; writing in one
  conversation goes through the same code as the list. A test counts the queries
  of every GET route in a small and a larger world, and a new route that asks
  per row fails it.
- **The user is told that nobody hears them** in the call's panel, and by the
  mute sound, as someone in a game does not look at the panel. When a microphone
  is there again it is opened, but only if they meant to talk: someone muted, or
  with push-to-talk not held, stays closed.
- **The chosen microphone is taken again when it is back**, instead of staying
  with the one that stood in for it.
- **With the microphone off, speaking is no sign of the user.**
- **A message pointed at is lit by an attribute**, not by a class that the next
  drawing of its row can take away.
- **A ticket without a name ends nothing.** Only another user's does.

## Consequences

- A microphone pulled out while muted is mentioned when the user unmutes, not
  before.
- The members list draws everyone. At a few thousand it will need to draw only
  what is on screen.
