# ADR 0142: Help keeps its size; stacked rows keep a gap

- Status: accepted
- Date: 2026-12-25
- Builds on: [ADR 0136](0136-polish-round-december.md)

## Context

Two things found by using the app:

- The help dialog (F1) grew and shrank as the user typed: its list had a
  maximum height but no fixed one, so a search with few matches, or none,
  made the dialog short and the field jumped.
- ADR 0136 put a small gap between the rows of the community list. The
  channel list had none: "oyun-sohbet" and "Oyun odası", or any two
  channels in a row, touched, so a selected row's background met its
  neighbour's hover. Home's list (Catch up, Friends, the conversations) and
  the members column had the same zero gap.

## Decision

- The help results sit in one box of a fixed height (`min(56vh, 520px)`,
  the list's old maximum). The list scrolls inside it, and "Nothing about
  ..." shows in it rather than below it, so the dialog is one size whatever
  is typed.
- The sidebar's channel lists, Home's rows and the members column's lists
  take `var(--space-1)` (4px) between rows, as the community list does.
  Gaps already larger (the lobby, Events, between categories) stay.

## Consequences

- Searching help no longer moves the dialog's field or its edges.
- A long channel list is a few pixels taller per row.
- The e2e scenario `help gaps` checks the dialog's height for all
  features, a few and none, and the row gaps in both themes.
