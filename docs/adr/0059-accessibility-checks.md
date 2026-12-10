# ADR 0059: Accessibility checks against WCAG 2.2 AA in every E2E run

- Status: accepted
- Date: 2026-12-11

## Context

Nothing checked whether Nosilence works for people who use a screen reader,
the keyboard alone, or need enough contrast to read. Burak chose an automated
check that stays in the E2E suite, so problems do not come back, with WCAG
2.2 level AA as the target, and every colour theme checked.

## Decision

- `tools/e2e` runs axe-core 4.14.1 (MPL-2.0, development only, not shipped)
  inside the page. `lib/a11y.mjs` injects it and returns the broken rules of
  WCAG 2.0, 2.1 and 2.2 at levels A and AA.
- Scenario 43 "accessibility" checks Catch up, a text channel with a
  message, the lobby, friends, a direct conversation, the quick switcher,
  Create or join, the community menu, every section of the user's and the
  community's settings, and the signed-out pages. Catch up, the channel, the
  first settings section and sign-in are checked in all eight looks (light and
  dark, four colours), since colour carries most of the contrast risk. Any
  broken rule fails the scenario; `results/accessibility.txt` lists them.
- The first run found 9 distinct problems (188 reports across screens and
  looks), all fixed:
  - Label in name (2.5.3): the status button, member rows, voice channels in
    the sidebar and the quick switcher button had names that did not contain
    their visible text. Names now start with what is seen; extra words come
    after it, as hidden text or in the label. The quick switcher button is
    named by its text and announces Ctrl+K with `aria-keyshortcuts`.
  - The composer `textarea` carried `aria-expanded`, which ARIA does not allow
    on it; `aria-autocomplete` stays.
  - Contrast (1.4.3), light looks: the faint grey of violet and ocean, the
    danger red, and peach's accent were darkened just enough for 4.5:1 on
    every background they sit on; the quick switcher's detail line uses the
    muted grey on the selected row.
  - Target size (2.5.8): a row per radio button, at least 28 px tall.
- axe reads the visible text of an element by joining its children with no
  space; separate parts (name and count) get a space between them in the
  markup (not drawn in flex layouts).
- A keyboard walk (Tab through the channel, Catch up and the lobby) found a
  visible focus ring on every stop and no trap; it was a one-off check, the
  dialogs' own focus handling is already covered by their tests.

## Consequences

- New screens and changes are checked on every E2E run; a missing name or a
  low-contrast colour fails it.
- axe finds about half of the WCAG problems that can be found automatically;
  reading order, sensible announcements and screen reader use still need a
  person now and then.
- Peach's accent and two light greys are slightly darker than in the 12c
  concept.
