# ADR 0146: A polish round: words in the right language, and true

- Status: accepted
- Date: 2026-12-25
- Builds on: [ADR 0145](0145-polish-repeats.md) ("New" from i18n),
  [ADR 0132](0132-community-statistics.md) (statistics)

## Context

After ADR 0145 found "New" written in English in the CSS, a sweep looked for
the same kind of slip: words in stylesheets, untranslated strings in
components, and every screen and settings section of the app in Turkish,
read for English left over. The settings were also looked at one by one.
Found:

- The closed spoiler box said "SPOILER" from the CSS, in every language.
- Help said messages take "lists and quotes"; lists are not formatted (a
  "- " line stays as it is). Underline, strike and code blocks, which are,
  went unnamed.
- With nothing written or said, Statistics said "Nothing yet" and then drew
  four empty charts on a "1" scale and "No messages yet".
- An invite without a limit, used once, read "1 use": a one-use link, to
  the eye.

The Turkish sweep of the channel, its dialogs and panels, user settings and
all fourteen community settings sections found nothing else.

## Decision

- The spoiler box's word comes from `communities.spoilerMark` through a
  `data-mark` attribute: SPOILER, SPOILER, GİZLİ (Turkish "hidden": short,
  and "sürpriz" alone does not mean a spoiler), СПОЙЛЕР.
- Help's formatting line names what there is: bold, italic, underline,
  strike, code, spoilers, code blocks and quotes, in four languages; its
  search words follow.
- Statistics with no messages and no voice show the tiles, "Nothing yet",
  and who came by which invite; the charts and liveliest channels come with
  the first message or minute in voice.
- An invite row says "Used 1 of 5 times" or "Used once, no limit" (new keys
  `usedOf` and `usedCount`, with a zero form); the limit choice keeps
  `usesCount` ("5 uses").

## Consequences

- Markdown lists stay unsupported; making them a feature is a choice of its
  own.
- Unit tests cover quiet statistics; the e2e scenario `polish words` covers
  the spoiler word in English and Turkish, help, quiet statistics and the
  invite row.
