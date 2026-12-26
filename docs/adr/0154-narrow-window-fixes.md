# ADR 0154: Fixes for a narrow window

- Status: accepted
- Date: 2026-12-26
- Builds on: [ADR 0068](0068-polish.md) (Catch up's ideas), [ADR 0036](0036-channel-categories.md)
  (the channel layout), [ADR 0153](0153-inbox-filters-in-two-rows.md)

## Context

The desktop window can be as narrow as 420 px. A polish round at 860, 720,
560 and 420 px found three places that broke:

- **Catch up's three ideas** stayed in one row at 860 px, the third tile cut
  off at the page's edge. The list was centred by auto margins, so it took
  its widest (three-in-a-row) width instead of the page's.
- **Members and roles** in community settings: the three columns (member,
  role, tools) did not fit at 720 px. The member column shrank to nothing,
  the role tag sat on the avatar and the tools ran past the edge.
- **Channels** in community settings: a channel row's tools (announcement,
  rename, delete) ran past the edge.

## Decision

- The ideas list takes the page's width (up to 760 px), so it wraps to two
  tiles, then one.
- The settings page is a size container (`settings`). Below 600 px the member
  table keeps two columns, name and role, and puts the tools on a line of
  their own under them.
- A channel row wraps: its tools go under the name, at the right, on one
  line, and the category list gives way. The layout's grid column is no
  wider than the page.
- Nothing changes in a wide window.

## Consequences

- The end-to-end `narrow window` scenario checks the ideas at 860 px and,
  at 720 and 420 px, that nothing in Members and roles or Channels ends past
  the page's edge and that members' names stay in sight. Against the old
  styles it fails.
