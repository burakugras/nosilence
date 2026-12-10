# ADR 0055: Visual identity

- Status: accepted (stage 1 of 3 done: the foundation; stage 2 the layout; stage 3 the signature touches)
- Date: 2026-12-10

## Context

Nosilence looked like a clean copy of Discord: a rail of round community
icons, a channel list, the chat and a members column, in Discord-like greys
and blurple. Burak wants a look of its own. After a round of concepts
(warm, geometric, gamer, arcade, pixel, lounge, and blends of them), he chose
"12c": a calm interface on a tinted page, the content on large rounded cards,
one brand colour (violet), and the colour living in a band of shapes at the
top of a community, inspired by the products he liked (Headspace, Cycle,
Tines) without copying any of them.

## Decision

Burak's choices: three stages, but the end result is the concept itself and
must not look like the old design; fonts under the SIL OFL are allowed
(the only exception to "CC0 or public domain" assets); two themes, Violet
(light) and Indigo Night (dark), following the system; the rail of round
icons goes, for a single sidebar. No feature is lost on the way: every
stage runs the whole end-to-end suite and is checked on screen in both
themes.

**Stage 1: the foundation.**

- **Colours.** Violet: page `#F5F3FA`, cards white, ink `#231F33`, accent
  `#5B3FD0`. Indigo Night: page `#120F24`, cards `#1B1733`, text `#EEEBFA`,
  accent `#9B87FF` (dark text on it). Pattern colours for both themes are
  tokens too (`--pattern-1` … `--pattern-4`), for the band in stage 2.
- **Type.** Bricolage Grotesque for headings, Inter for text, JetBrains Mono
  for small uppercase labels (section titles, card labels, key caps).
  Bundled with the app (`@fontsource/*` 5.3.0): no request leaves for fonts,
  and they work offline.
- **Shape.** The page is tinted; the main column, the members column and the
  search results are rounded cards (24 px) with a 12 px gutter. Buttons are
  pills; fields and cards rounder.
- **People without a picture** get a figure (head and shoulders) in two
  tones of their colour instead of an initial.
- Pages lay out by the width of the main card (a container query), not the
  window's, so a panel opening beside them (the inbox) stacks the home page
  instead of crushing it.

## Consequences

- `--bg-page`, `--font-display`, `--font-mono`, `--radius-xl`,
  `--radius-pill`, `--accent-soft`, `--pattern-*` and `--gutter` join the
  tokens; the old ones keep their names, so every screen moved at once.
- The fonts add about 540 KB to the build (every script, the weights
  used); a browser downloads only what a page needs, about 350 KB for Latin
  and Latin Extended (Turkish).
- The rail and the community page change in stage 2.
