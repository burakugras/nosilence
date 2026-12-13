# ADR 0085: Graphite, a fifth colour

- Status: accepted
- Date: 2026-12-14

## Context

Settings > Appearance offers four colours (ADR 0055): Violet, Ocean, Matcha
and Peach, each with a dark and a light version. Burak asked for one in the
colours of VS Code's dark theme.

Options:

- **Dark Modern with Dark+'s syntax colours in the pattern**: today's neutral
  greys and blue for the interface, and the older theme's code colours (blue,
  teal, purple, yellow) for the pattern band, so the one colourful place
  stays colourful;
- **Dark Modern only**: closest to the editor, but the pattern goes grey;
- **classic Dark+**: the warmer greys many people picture, but an older look.

Burak chose the first, named **Graphite**: "VS Code" is Microsoft's mark, so
it is not used in the app.

## Decision

- **Dark:** page `#181818`, cards `#1f1f1f`, borders `#2b2b2b`, text
  `#cccccc`. The pattern is in `#569cd6`, `#c586c0`, `#4ec9b0` and `#dcdcaa`.
- **Accent:** the editor's link blue `#4daafc` with dark text on it, not
  its button blue `#0078d4`. That blue as text on the dark cards is under the
  4.5:1 contrast the app keeps (ADR 0059).
- **Faint text:** `#929292`, a step lighter than the editor's, to stay at 4.5:1
  on raised cards.
- **Light:** the editor's light theme (Light Modern): page `#f8f8f8`, white
  cards, accent `#005fb8`. The pattern uses pastel versions of the same four
  colours.
- The colour cards in Appearance sit five in a row.
- **Tests:**
  - A unit test checks that every colour except Violet has a dark and a light
    block in `index.css`.
  - The end-to-end accessibility scenario checks contrast in Graphite too.

## Consequences

- A new colour needs its two token blocks, a swatch, its name in the four
  languages and a place in the accessibility scenario.
