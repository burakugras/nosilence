# ADR 0048: Illustrations in empty places

- Status: superseded by ADR 0055 (2026-12-10: the illustrations are gone; empty places show a small mark of four shapes)
- Date: 2026-12-04

## Context

Many places look bare: an empty channel, a quiet Home, empty tabs and panels.
Burak asked for faint illustrations there, in the background. His taste
(calm grey line art for everyday screens, small scenes with a story, warm and
friendly) sets the tone.

## Decision

Burak's choices: 1C, 2B, 3A, 4A.

1. **Our own drawings now, commissioned art later (1C).** Six flat,
   coloured scenes as inline SVG in `ui/Illustration.tsx`, each with a small
   story on a soft round backing: our character jumping and waving with big
   headphones beside a voice bubble (`hello`), a cat asleep on a cushion
   under a moonlit window with tea steaming (`quiet`), a paper plane looping
   in to a mailbox with a letter waiting (`letters`), a calendar with a
   starred day and balloons (`calendar`), a magnifier puzzling over pages
   (`search`), and a wide background of two friends waving from hills, their
   voices travelling as notes (`meadow`). One tight palette (the accent's
   purples, gold and pink, skin, ink) as CSS variables; the light parts
   follow the theme, and white parts get a soft edge on light pages.
   Two first attempts, thin grey lines and then bold single objects, were
   neither clear nor pleasing (Burak): what counts is a good-looking drawing,
   not how few things it has. Replacing a scene means changing that file.
   No dependency, no licence.
2. **Empty states and background scenes (2B).** Small drawings above the
   words of an empty channel or community, the quiet "Active now", no
   upcoming events, the empty friend tabs, no direct messages, no search
   results, nothing saved or pinned, no events planned. The big `meadow` scene
   sits faintly at the bottom right behind Home, and behind a channel or
   conversation with fewer than twelve messages; it hides on narrow pages.
3. **Still, and the background stays behind (3A).** The small scenes in
   full colour; the background scene at 22 % opacity with its edges melting
   into the page. No motion. Decorative only: hidden from screen readers and
   never in the way of a click or a selection.
4. **A pull request of its own (4A).**

## Consequences

- No server change; a few kilobytes of SVG in the bundle.
- The scenes are simple by design; commissioned illustrations can replace
  them later without touching the pages.
