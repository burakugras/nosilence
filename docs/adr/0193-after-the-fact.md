# 0193: After the fact

Date: 2026-12-30

## Context

The sixth round of looking for weak places asked what still works for someone
who no longer may, what an app left open keeps, and what a computer with the
wrong time does. Each was tried on the running app or server before anything was
changed. It found:

- **A reminder told former members about a place.** When it fell due, the server
  sent the community's and the channel's present names to whoever had set it,
  also after they had left or been removed.
- **Two tabs, two accounts.** If one tab was without its connection while another
  signed out and someone else signed in, the first went on showing the first
  account, and what it sent went out as the second.
- **Deleted messages stayed in memory** when their conversation, or their
  community, was not the open one, and showed for a moment on going back.
- **A clock that is off.** Two hours ahead, "remind me in 1 hour" was three hours
  away, and someone timed out got a message box. Two hours behind, that reminder
  and "mute for 1 hour" were refused.
- **Opened pictures and files were kept until the app closed**, however many.

Tried and sound: every route of the API asked by a former member, who gets no
more than a stranger, and their own lists; memory, page nodes and listeners over
260 changes of channel and 65 visits to Home (level at 10 to 12 MB).

## Decision

- **Who may read is asked when a reminder fires**, not only when it is set.
- **The ticket for the live connection says whose it is.** Another user than the
  one on the page ends the session there, as a sign-out does (ADR 0192).
- **Deletions reach the user's own connection** from all their communities
  (`messages_gone`: ids only, or the account that is gone), as they do for
  conversations. The app drops the messages, what quotes them (inbox, saved,
  newest message on a card) and their opened files.
- **Times that go to the server or come from it use its clock**
  (`data/clock.ts`). Every answer carries the time; a difference of five seconds
  or more is kept and added. The desktop app may read that header.
- **Opened files have a limit**: of those not on screen, the least recently seen
  go once they are over 150 MB together.

Not chosen: telling people their clock is wrong. Nothing is left for them to do,
and message times are right anyway, as they come from the server.

## Consequences

- A wrong time zone with a right-looking clock still shows wrong times: the app
  cannot know where the computer is.
- A deletion is one more small message to every member who is online.
- A conversation's message edited while it is closed makes that conversation load
  afresh on the next visit.
- A video from a message watched together stays open until the app closes.
- The probe of every route (ADR 0148) now also asks as someone who was a member.
