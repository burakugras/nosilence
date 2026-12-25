# ADR 0139: Settings in one shape, and colour on the home page

- Status: accepted
- Date: 2026-12-25
- Builds on: [ADR 0055](0055-visual-identity.md) (the empty mark and the pattern colours)

## Context

A walk through every settings section in both themes showed that the
sections did not share a shape. Three of them (Notifications, Username and
privacy, Call identity) were one form whose 420 px limit also held their
words, so the page narrowed when the user moved to them; the voice section's
fields were 480 px and the community name 440 px where every other field is
420 px. Reports and webhooks said "nothing" in a plain line while the other
lists used the empty box. The slow mode box drew two lines at its foot,
because the plain list's row line met the box's edge. Some field labels
(welcome text, rules, words and phrases) were in body text, not in the small
muted label every other field has. On the home page the three ways on had
pale tiles and the activity panel was the page's grey, which Burak finds too
close to the background.

## Decision

- Two widths only in settings: words run the section's width; fields and
  forms keep 420 px. Wider things that are one piece (card choices, the
  welcome screen, the danger zone) keep 560 px. A section that is one form
  (`section.stack-form`) is not limited itself; its children other than
  paragraphs are.
- Every empty list in community settings is the empty box (`EmptyState`).
- A slow mode row draws no line at its foot; the box draws the edges.
- The welcome text, rules and word filter labels use the field label style.
- Each of the home page's ways on wears one of the theme's pattern colours,
  its mark a deep shade of the same colour (`color-mix` with black, 35 %);
  the activity panel is a framed card like the ways on.

## Consequences

- Moving between settings sections no longer moves the text.
- The scenario `81-settings-look` measures the words and fields of five
  sections, checks the empty boxes and the slow mode foot.
