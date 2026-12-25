# ADR 0145: A polish round: things said twice

- Status: accepted
- Date: 2026-12-25
- Builds on: [ADR 0114](0114-polish-round-24.md) (polls),
  [ADR 0093](0093-polish-round-8.md) (the day's line)

## Context

A polish round through messages of every kind (replies, reactions, quotes,
code, links, an edit, a poll) and Home at 1024px found things said twice or
said before there was anything to say:

- A poll with no votes yet showed "0% · 0" on every option, while its foot
  already said "0 votes".
- With nothing new, Catch up said "You are all caught up." in its band and
  again in an empty state just under the filters.
- When the day began with the first message the reader had not seen, the
  day's line and the red "New" line stood 20px apart: two lines. The "New"
  label was also written in the CSS, in English, whatever the language.
- On Friends, the Online, All and Blocked tabs each showed a heading ("Online
  — 1") right under the tab that already said it.

## Decision

- An option shows its share and count only once the poll has a vote; until
  then its name is all it says, on screen and to a screen reader.
- In All, Catch up's band is the one place that says "caught up"; the empty
  state shows only under a filter ("Nothing here right now"). The unused
  `home.youAreAllCaughtUp` key is gone.
- The "New" label comes from `communities.newMark` (New, Neu, Yeni, Новые),
  through a `data-new` attribute. On the day's first message, the day's line
  turns red and carries "New" at its end; the message's own line is not
  drawn.
- `People` on Friends takes `heading={false}` where a tab holds one list; the
  list keeps its name for screen readers. Pending, with two lists, keeps
  both headings.

## Consequences

- A unit test covers the poll before and after its first vote; the e2e
  scenario `polish repeats` covers the day's line in both themes, the poll,
  the Friends heading and Catch up.
