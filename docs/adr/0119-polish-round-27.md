# ADR 0119: Twenty-seventh polish round, emoji, GIFs, stickers and reactions

- Status: accepted
- Date: 2026-12-23

## Context

No earlier round looked at the ways people express themselves: the emoji
picker, the `:` suggestions, the GIF and sticker picker, a community's emoji
and stickers in its settings, and reactions. A tour in both themes found:

- With no match, the picker said "No emoji found." one word per line. The
  words sat in one of the grid's 34px cells.
- The search matched the middle of words. "fire" put 👨‍🚒 (man firefighter)
  before 🔥, and "cat" found ✖️ (multiplication) and 🈸 (application). The
  `:` suggestions ranked better, but still took the middle of a word last.
- The picker showed no name. Only a screen reader heard what a community
  emoji is called, so members could not learn its `:name:`.
- The quick reactions were always the same eight, even for someone who
  reacts with one community emoji all day.

Burak chose all four.

## Decision

**A. Nothing found, on one line.**

- Loading and "No emoji found." sit where the grid would be, over the
  picker's whole width, centred and muted (`.emoji-none`, `role="status"`).

**B. One ranking for search and suggestions.**

- `emojiRank(name, query)` (`ui/emojiList.ts`) splits both into words on
  anything not a letter or digit, so "thumbs up", `thumbs_up` and
  "flag: Turkey" read alike.
- It returns 0 for the name itself, 1 for a name that starts with the query
  and 2 for a later word that does. The middle of a word does not count.
- The picker and `emojiSuggestions` both sort by it, and keep the data's
  order within a rank. The community's own emoji still come first.

**C. The name under the grid.**

- A strip under the grid shows the emoji pointed at or focused. It shows it
  large, with what one types for it: `:fire:`, `:party_blob:`.
- With nothing pointed at, it shows the first emoji shown.
- It shows only an emoji still in the grid, so a search that takes the
  pointed one away leaves no name behind.
- The strip is `aria-hidden`, because each button is named already. The
  buttons lose their `title`, as the strip says the same.
- The picker grows from 300 to 340px, so the grid keeps its room.

**D. Recent reactions first.**

- Adding a reaction remembers it on this device (`recentReactions.ts`,
  `nosilence.recentReactions`, up to 24 kept). The common eight fill the rest
  of the row, which keeps its length.
- A community emoji shows only in its own community. Elsewhere it is passed
  over, and the next recent one takes its place.
- The row is read once as the popover opens, so it does not reorder under
  the pointer.

## Consequences

- Searching no longer finds an emoji by a piece inside a word.
- Recent reactions are not synced between devices, the same as the skin tone.
- Tests:
  - `ui/emojiPicker.test.tsx`: ranking, best match first, nothing found,
    the preview, and recent reactions.
  - `communities/emojiSuggest.test.ts`: the name itself first, no mid-word
    matches.
