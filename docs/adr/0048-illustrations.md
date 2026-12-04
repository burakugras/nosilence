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

1. **Our own drawings now, commissioned art later (1C).** Six simple
   scenes as inline SVG in `ui/Illustration.tsx`, each one clear subject on
   a soft patch of the accent colour: someone with headphones waving
   (`hello`), a moon with sleepy z's (`quiet`), a paper plane (`letters`), a
   calendar with a tick (`calendar`), a magnifier (`search`), and a wide
   background of two friends with headphones whose voices meet (`meadow`).
   Thick round strokes in `currentColor`, so both themes need nothing more.
   A first version with thin lines and many small details looked busy and
   too faint (Burak): one subject, bold lines, no decoration. Replacing a
   scene means changing it in that one file. No dependency, no licence.
2. **Empty states and background scenes (2B).** Small drawings above the
   words of an empty channel or community, the quiet "Active now", no
   upcoming events, the empty friend tabs, no direct messages, no search
   results, nothing saved or pinned, no events planned. The big `meadow` scene
   sits faintly at the bottom right behind Home, and behind a channel or
   conversation with fewer than twelve messages; it hides on narrow pages.
3. **Quiet but clear, and still (3A).** The background scene at 14 %
   opacity; the small ones in the muted text colour at 85 %, readable at a
   glance (Burak: the first, fainter ones were not). No motion. Decorative only: hidden
   from screen readers and never in the way of a click or a selection.
4. **A pull request of its own (4A).**

## Consequences

- No server change; a few kilobytes of SVG in the bundle.
- The scenes are simple by design; commissioned illustrations can replace
  them later without touching the pages.
