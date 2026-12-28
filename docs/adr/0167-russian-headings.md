# ADR 0167: Russian headings in Golos Text

- Status: accepted
- Date: 2026-12-28
- Builds on: ADR 0055 (visual identity), ADR 0084 (languages)

## Context

Bricolage Grotesque, our display font, has no Cyrillic letters. Russian headings
fell back to Inter, the text font, in its semibold: beside a Latin name in the
same heading they looked thin and plain.

## Decision

- **Golos Text for the Cyrillic letters of headings** (Burak's choice of four,
  drawn with the app's own headings). `--font-display` names it after
  Bricolage, so Latin letters stay as they are, also inside a Russian heading.
- In weights 600 and 700. Headings of 800 use the 700: its 800 is heavier than
  Bricolage's, and the two stood out from each other in one line.
- Bundled with the app (`@fontsource/golos-text` 5.3.0, OFL-1.1), as the others.

## Options considered

- **Onest**: soft and the smallest files, but thinner than Bricolage.
- **Geologica**: more character, but wide; Russian words are long already.
- **Unbounded**: the most striking, too wide for our headers.
- Manrope, Wix Madefor Display, Rubik and Montserrat were drawn too: too thin,
  or close to one of the above.

## Consequences

- The font is fetched only when Cyrillic letters show in a heading, in any
  language; a user's name counts too.
- The scenario "language" checks both.
