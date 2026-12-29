# 0188: The app's own frame while it starts

Date: 2026-12-30

## Context

Until the server had said who is signed in, and until the account's keys were
open, everyone saw the sign-in page's layout with "Loading…" in its card. For
someone signed in the whole window then changed at once. The theme was also set
only when the start's code ran: a light window began dark for a moment.

## Decision

**The frame.** Where someone was signed in when the app was last open,
`StartFrame` is drawn instead: the columns, the name and the user's panel where
they will be, and grey shapes for the rest. It is made of the layout's own
classes, so widths, themes, a narrow window and a phone follow by themselves.
Its shapes appear after a quarter second (ADR 0100): a quick start shows the
frame alone, which then stays in place. After two seconds it says what it waits
for. If the server is not heard, or the keys do not open, that is said in the
page's place, with the same buttons as before.

The members column no longer slides in by itself: after the frame it left and
came back. It slides when the user opens it.

**What the device keeps** is one mark, `nosilence.signed-in`: that someone was,
not who. It decides only what is drawn; the server still decides who gets in.
It goes at signing out and when the server says nobody is signed in. Without it
the sign-in page is shown as before, and so it is for an account that has no
username yet.

**The theme first.** `themeNow.ts` (the theme without React) runs in `main.tsx`,
and the built page marks that script `blocking="render"`, so nothing is drawn
before it. A browser that does not know the attribute may still show the default
colours for a moment.

**The tab's icon** was the one the project template came with. It is now the
brand's wave.

Alternatives, shown as designs before choosing:

- _The logo alone in the middle._ Clear, but a second picture that flashes by
  in a start of a fifth of a second.
- _Home's mosaic over the whole window._ The most colourful, and too much at
  every start; it fits only when Home is what opens.

## Consequences

- The rows are a guess: the list may turn out shorter or longer.
- The first start after this update still shows the old layout once; the mark is
  not there yet.
