# ADR 0165: Words on tints, and edges in line

- Status: accepted
- Date: 2026-12-28
- Builds on: ADR 0063 (design tokens), ADR 0099 (the edit field grows),
  ADR 0157 (long words), ADR 0162 (media gallery)

## Context

A polish round opened 74 screens on a computer, in English and Turkish, light
and dark, with a channel in use: long messages, files, a thread, a call. Each
was measured (cut text, small targets, axe) and looked at. It found:

- The message box stayed one line high whatever was written in it, so only the
  last line of a longer message was in sight.
- Small words on a tint of their own colour ("You are here", "Missed call",
  "Replied to you") were as low as 2.5:1 in the light themes. Every rule of that
  kind was then measured in all ten looks: 32 of 34 could fall below 4.5:1.
- Under a quoted answer the author's name was partly covered by the quote, so
  less than 24 px of it could be pressed.
- In the lobby the list ended 48 px before the room's card above it; Catch up's
  ideas began to the right of the filters; "Copy" on the Friends page
  lay on the friends' pictures in German, Russian and Turkish.
- In Turkish and German a voice channel's button was not called what it shows
  ("Genel 0/8").

## Decision

- **The message box grows** with its lines up to 160 px, then scrolls, in
  channels, conversations and threads. Browsers without `field-sizing` keep one
  line that scrolls.
- **`--ink-accent`, `--ink-success`, `--ink-danger`, `--ink-warning`** for a word
  or an icon on a tint of the same colour: the colour taken towards the text's,
  as far as the measurement asked for. The plain colours stay for fills, dots
  and lines.
- The quote no longer covers the name; the lobby's and Catch up's edges are in
  line; a friend's picture without room beside "Copy" is not shown; the two
  labels begin with the name and the count.

## Consequences

- The end-to-end scenario "tints and edges" measures every such rule in the
  stylesheet, in every look: a new faint tag fails there.
- Tags in the light themes are a little darker than before.
