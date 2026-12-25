# ADR 0140: Mentions by name in the inbox and search, one row of inbox filters, the call in sight

- Status: accepted
- Date: 2026-12-25
- Builds on: [ADR 0068](0068-polish.md) (mentions by display name),
  [ADR 0089](0089-leftover-english.md) (mentions as names in Catch up),
  [ADR 0049](0049-inbox.md) (the inbox)

## Context

A polish round through the panels and pages that the last one did not cover
found four things:

- In the inbox and in search results a mention read as the raw username
  (`@e2e_a_mx3uf7yr_7 can you lead?`), while the message itself and Catch
  up show the display name.
- The inbox has six filters; in its 346 px panel they went on to a second
  line, "Reminders" alone below the others.
- In a window 860 px high, joining a voice channel left the people in it
  under the voice panel: the channel list had to be scrolled to see them.
  Measuring showed a second cause: each person's hidden "is speaking" words
  for screen readers sat out of the flow below the row, made the list 34 px
  taller than its rows and kept its foot fading.
- The friends page was held to the 760 px of a plain page, though its
  layout has two columns up to 1040 px, and it sat to the left of a wide
  window.

## Decision

- `communities/mentionNames.ts` holds who can be mentioned in a place
  (`mentionable`) and `mentionNamer()`, which asks for each place's people
  once per list. Catch up, the inbox and both search sources write mentions
  with display names through it. A message without mentions is left as it
  is and asks for nothing.
- The inbox filters are one row that scrolls sideways: no scrollbar, a
  mouse wheel turns it, a chosen filter scrolls into sight, and each end
  fades where more filters are (`data-more` start/end/both, set on scroll
  and resize).
- Once the user shows in their voice channel's list, the channel list
  scrolls that channel and its people into sight (`block: nearest`), with a
  scroll margin for the list's padding; the hidden words of a person in a
  voice channel are pinned inside the person's row.
- The friends page is a wide page: up to 1040 px, in the middle.

## Consequences

- The scenario `81-inbox-look` checks the display name in the inbox and in
  search, the single row of filters, the people of the call in sight with
  no fade below, and the friends page in the middle at 1700 px.
- A search for a username still finds the message (the match runs on the
  text as written), but the shown text has the display name.
