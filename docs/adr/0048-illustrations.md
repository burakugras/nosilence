# ADR 0048: Illustrations in empty places

- Status: accepted
- Date: 2026-12-04

## Context

Many places look bare: an empty channel, a quiet Home, empty tabs and panels.
Burak asked for faint illustrations there, in the background. His taste
(calm grey line art for everyday screens, small scenes with a story, warm and
friendly) sets the tone.

## Decision

Burak's choices: 1C, 2B, 3A, 4A.

1. **Our own line drawings now, commissioned art later (1C).** Six scenes as
   inline SVG in `ui/Illustration.tsx`: someone with headphones waving
   (`hello`), resting with a mug and a sleeping cat (`quiet`), a paper plane
   and an envelope (`letters`), a calendar with a balloon (`calendar`), a
   magnifier over a page (`search`), and a wide background of two friends on
   hills with their voices meeting between them (`meadow`). Thin round
   strokes in `currentColor`, so both themes need nothing more; replacing a
   scene means changing it in that one file. No dependency, no licence to
   track.
2. **Empty states and background scenes (2B).** Small drawings above the
   words of an empty channel or community, the quiet "Active now", no
   upcoming events, the empty friend tabs, no direct messages, no search
   results, nothing saved or pinned, no events planned. The big `meadow` scene
   sits faintly at the bottom right behind Home, and behind a channel or
   conversation with fewer than twelve messages; it hides on narrow pages.
3. **Faint and still (3A).** The background scene at 8 % opacity, the small
   ones at 40 % of the muted text colour. No motion. Decorative only: hidden
   from screen readers and never in the way of a click or a selection.
4. **A pull request of its own (4A).**

## Consequences

- No server change; a few kilobytes of SVG in the bundle.
- The scenes are simple by design; commissioned illustrations can replace
  them later without touching the pages.
