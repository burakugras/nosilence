# ADR 0157: Long words and small windows

- Status: accepted
- Date: 2026-12-27
- Builds on: [ADR 0154](0154-narrow-window-fixes.md),
  [ADR 0155](0155-call-screens-keep-their-room.md); ADR 0084 (four languages),
  ADR 0096 (starting names in the reader's language), ADR 0120 (ready times)

## Context

A polish round opened 73 screens by script, each in four shapes: English dark
at 1280x800, German light at 1024x700, Russian dark at 860x640, Turkish light
at 420x760. The language and the size were switched while the screen was open.
A script measured cut text, boxes outside the window and small targets, ran
axe, and the pictures were read by eye. It found:

- On a Sunday "Tomorrow" and "Next week" were the same moment.
- An open panel (pins, emoji, a member's card) stayed where it was when the
  window changed size, and could end outside it.
- After a change of language the starting names ("general", "Text channels")
  and Catch up's cards kept the old one until the next load, beside a message
  box that already said "#allgemein".
- A date at the end of a Russian sentence had two full stops ("2027 г..").
- Capitals follow the reader's language: a community called "Friday night"
  read "FRİDAY NİGHT" in Turkish.
- At 420 px, community settings squeezed the community's name beside the
  sections into five lines, which stretched the open section into a circle;
  the open section could be out of sight; colour names ran past their cards;
  the shortcuts' words broke into four lines.
- With the members in view at 1024 px, a thread shared 498 px with its
  channel, and the header's buttons shrank to 18 px.
- Longer words were cut in the voice panel, the sound effects, the message
  box and "Create or join". Several targets were under 24 px (WCAG 2.5.8).
- "Community not found", an invalid invite and "conversation not found"
  looked different from the app's other empty places.

## Decision

- **Ready times:** no "Next week" when next Monday is tomorrow.
- **Panels** are placed again when the window changes size.
- **Language:** starting names and Catch up's words are written again when
  the language changes. Panels opened before the change keep their words until
  opened again.
- **Dates:** the Russian short date goes without "г.".
- **Names somebody wrote** (communities, categories) are shown as written,
  not in capitals. The app's own small labels keep their capitals.
- **Settings in a narrow window:** the sections alone in one row, the open one
  scrolled into sight. Colours take as many columns as their names allow, the
  statistics four or two, and a shortcut's keys wrap before its words.
- **Threads** take the whole column when it, not the window, is under 700 px.
- **Words:** shorter ones where they were cut, and the same Russian names for
  the settings' sections as for their pages. The message box's hint is one
  line; its tools go under the text from 640 px down. "Events" on Home is an
  icon in a narrow column.
- **Targets** of at least 24 px for the header's buttons, "New group", people
  in a voice channel, "End poll", "Revoke" and the lobby's "Join".
- **A code block** that scrolls sideways is a Tab stop, so the arrow keys can
  read it to its end.
- The three "not found" pages use the app's empty place (ADR 0055).

## Consequences

- A new end-to-end scenario ("long words") switches language and size with
  the app open: panels stay inside, the sections stay in one row, colour names
  fit. Unit tests cover the ready times, dates, names, panels and sections.
- axe still reports the voice panel's connection button (WCAG 2.5.3): its
  label is the visible text with punctuation between the parts, which the rule
  allows. Left as it is.
- Mentions inside a line stay 22 px high: targets in a sentence are exempt.
