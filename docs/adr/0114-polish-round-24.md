# ADR 0114: Twenty-fourth polish round: polls and threads

- Status: accepted
- Date: 2026-12-23

## Context

This round looked at polls (one answer, several answers, a long option,
an ended one) and a thread with a few replies, in both themes. Three things
stood out:

1. **A thread showed the channel's messages above its first one.** In the
   tour, the polls before the thread's first message were in the thread's
   panel.
   - The panel is a `TextChannel`, and it kept its last messages (ADR 0080)
     under the channel's key, `messages:<channel>`.
   - Opened, it began with the channel's kept messages. It also wrote its
     own messages there, so the channel could show the thread's replies for
     a moment when opened again.
2. **An ended poll did not say who won.** The pick marks stayed, and only a
   light green bar told the winner apart.
3. **A poll with several answers added up to more than 100%.** One person
   picking Chips and Pizza showed 100% on both, under "1 vote".

## Decision

1. **Each thread keeps its own last messages**, under
   `messages:<channel>:thread:<thread>`. The panel begins with the thread's
   first message, with its author.
2. **An ended poll shows its result.**
   - The pick marks go. The winning option has a check.
   - The footer names the winner ("19:00 won"), in green, or says "Tie".
   - With no votes, it names no winner.
3. **A poll with several answers counts people**, as "1 person voted".
   Under the question, it says the shares are of the people who voted. A
   poll with one answer still counts votes, which there is the same number.

## Consequences

- The e2e threads scenario has a message from A before the thread's first
  one, and checks that the panel does not show it.
- The e2e polls scenario checks "Tie" and the missing marks on the ended
  poll, and "0 people voted" on the poll with several answers.
