# ADR 0064: Tokens everywhere in the stylesheet

- Status: accepted
- Date: 2026-12-12

## Context

The design audit (ADR 0063) also counted the plain values in
`client/src/index.css`:

- 49 colours, mostly white text on a strong colour, the black of video, and
  the theme cards' own colours.
- 46 text sizes and 36 radii.
- 127 spaces.
- 2 font stacks typed out, 2 fallbacks next to tokens that always exist, and
  z-index values from 1 to 40 with no scale.

It also found 11 classes no screen uses, and 23 class names with no style.
The tokens (ADR 0016, ADR 0055) were the rule, but these values bypassed
them. A theme or a colour could not reach them, and the same thing was drawn
at slightly different sizes.

## Decision

**Colours, radii, text sizes and the spaces between things come from a
token.** New tokens:

- **Colours that are the same in every theme:**
  - `--on-color` for text on danger, success or a coloured badge.
  - `--media-bg`, `--media-bar`, `--media-line` and `--media-text` for video
    and screen share, whose frame is always black.
  - `--scrim` (60%) and `--scrim-strong` (80%) over pictures and behind
    dialogs, and `--glass` for a button on a dark picture.
  - `--shadow-s` and `--shadow-m`.
- **Theme preview:** `--preview-light-*` and `--preview-dark-*` (page, card,
  border), set by each colour. The Appearance cards now show the chosen
  colour's light and dark pages, not always violet's.
- **Spaces:** `--space-0-5` (2 px) and `--space-1-5` (6 px). These two were
  already the most common plain values (49 and 52 places). Adding them keeps
  every screen as it was, where rounding would have moved dozens of things.
- **Text:**
  - `--text-3xs` (10 px) for counts in small circles, and `--text-2xs`
    (11 px) for small mono labels.
  - `--text-2xl`, `--text-3xl` and `--text-4xl` (24, 28, 34 px) for display
    headings. The lobby's name goes from 30 to 28 px.
- **Radii:**
  - `--radius-2xs` (2 px) and `--radius-xs` (4 px).
  - `--leaf` and `--leaf-turned`, the pattern's shape (round but for one
    corner) as percentages, so one token fits every square size. The Catch up
    mark becomes the same leaf as a community's.
- **Layers:** `--z-drawer`, `--z-tooltip`, `--z-popover`, `--z-bubble`,
  `--z-modal` and `--z-viewer`. Values under 10 order things inside one part
  and stay as numbers.

**Plain pixels are left only where they are a part's own size**, as the
stylesheet's header says:

- the inside of a small control (a chip's `1px 8px`, a pill's `3px 9px`);
- an offset that lines up with an avatar or icon (`30px`, `34px`);
- the size of an emoji, icon or initials;
- a hairline.

**Code is in JetBrains Mono** (`--font-mono`), like every other mono text,
instead of the system's monospace.

**Cleanup:**

- The Home page's old styles are removed. Those are the "Active now" cards
  and their avatar row (`active-*`, `avatar-row`, `avatar-more`, `home-page`,
  `home-aside`), whose markup left with Catch up (ADR 0056).
- Error lines in the identity and verify views used a class `error` with no
  style. They now use `form-message`, red like every other form error.
- The other class names without a style are hooks for tests or for a parent
  rule, and are kept.
- `!important` stays only on `.only-narrow`, a utility that must win.

## Consequences

The change was checked by drawing every screen twice in the same state, once
with the old stylesheet and once with the new, and comparing the pixels, in
both themes and at 1280 and 1920 px. Only the intended changes differ:

- code text, now in JetBrains Mono;
- the lobby's name;
- the corners of key caps, the sign-in picture and voice message bars;
- the spoiler label, now 10 px instead of 9 px.

Everything else is identical.
