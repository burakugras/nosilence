# ADR 0153: The inbox filters in two rows

- Status: accepted
- Date: 2026-12-26
- Supersedes: the sideways-scrolling filter row of [ADR 0140](0140-polish-inbox-and-call-list.md)
- Builds on: [ADR 0049](0049-inbox.md) (the inbox)

## Context

The inbox has six filters (All, Mentions, Replies, Calls, Groups,
Reminders). They do not fit one line of the panel, so ADR 0140 made the row
scroll sideways with its ends faded. Burak found the buttons at the ends
hard to choose: half hidden under the fade, they were small targets that
moved under the pointer.

Options: two rows of three; arrow buttons at the ends of the one row; or the
last two filters in a "More" menu. Burak chose two rows.

## Decision

- **Two rows of three, equal width** (a grid), every filter whole and in
  place. The scrolling, the fades, the wheel handling and their measuring
  are gone.
- Each button is 28 px high (was 26) and carries its name as a tooltip,
  should a language ever cut it short; today every language fits (the
  narrowest is the Russian "Напоминания").

## Consequences

- The filters take one more line (about 30 px).
- The end-to-end `inbox look` scenario checks two rows, each filter whole
  inside the row, and that a click chooses the ones at the ends.
