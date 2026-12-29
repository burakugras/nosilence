# 0189: What arrives together takes turns

Date: 2026-12-30

## Context

A round of sending every kind of request several times at the same moment, as a
double click or two people do, and of looking at what a session can still do
after it ended. It found:

- Server errors (500) or an unexplained "Conflict" when two people asked each
  other to be friends, opened a conversation at once, or anything was deleted,
  left or banned twice.
- Checks that no longer held when the change was made: withdrawing the offer of
  a community and accepting it could both succeed; an owner could be made a
  member, or leave, just after becoming the owner; one reset link could set two
  passwords; a new key of a community could go to someone just removed, and the
  request for the next one was lost.
- **A signed-out session went on listening.** Only the user's own topic closed
  the connection. A program that never joined it kept hearing its communities
  after "sign out the other devices", and a ticket made before opened a new
  connection for a minute after.
- **A sign-in with the old password could outlive the new one.** Checking a
  password takes a tenth of a second; a session made after the change had
  signed everyone out stayed. Half-done sign-ins and codes for the desktop app
  stayed as well.

## Decision

**In turn.** `Repo.in_turn/3` locks the row a change is about (the community, the
group, both people) and the checks are made inside, on what the one before
left. Who is in a community and as what (joining, leaving, removing, banning,
roles, time-outs, handing over) goes through `Communities.in_turn/2`. The lock
does not hold up messages. An error is returned before anything is written, so
it also works inside a larger transaction, such as deleting an account.

**Deleting something gone** answers "not found" (`Repo.remove/1`), as it would a
moment later, and is announced and logged once.

**Every channel follows its session.** It listens for the session's end, then
asks whether the session is still there, so an end in between is not missed; so
does the connection when it opens. Membership is asked again in the same way
once the community's topic is heard.

**A session belongs to the password it was opened with.** Sessions, tickets and
codes are saved only while the password is the one that was checked. A new
password also ends tickets, codes and reset links.

**A browser that keeps nothing** (site data blocked) no longer ends at "Your
messages could not be opened": the keys stay in memory until the page closes and
come from the server again at the next start. This holds only for a refusal. A
store that failed once is still an error, since it holds this device's identity.

Smaller: "is typing" said before the live connection is up is sent when it is
(it was lost, and the next one is seconds later); one file cannot go with two
messages; uploads begun together do not share the same room in the quota;
the withdrawn (yanked) `serde` and `pin-project-lite` versions are replaced.

Alternatives:

- _Catch the database's errors and try again._ Handles two inserts, not a check
  that no longer holds.
- _Serializable transactions._ Correct without naming locks, but any of them may
  fail and has to be repeated, with what it announced.

## Consequences

- `in_turn_test.exs` uses real connections outside the test sandbox, where
  requests do overlap; the E2E scenarios `at once` and `nothing kept` check the
  running app.
- A new action on members has to go through `Communities.in_turn/2`.
- Limits that count (channels, invites) can still be passed by one (ADR 0183).
- `field-offset` 0.3.6 (Linux desktop only) is yanked too. The version that
  replaces it is three days old; it waits for our two weeks.
