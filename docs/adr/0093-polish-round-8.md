# ADR 0093: Eighth polish round: the message flow and personal colour

- Status: accepted
- Date: 2026-12-14

## Context

The app works, but long conversations read as one stream: nothing showed
where one day ended and the next began, only each message's own time. The
system's grey scroll bars sat on the coloured cards. The Send button looked
the same with nothing typed. And colour, which the design keeps for a few
places (ADR 0055), lived on Home, the lobby and the person card, but not on
the pages people use most: Friends, the start of a direct conversation, the
user panel, a community's channels.

Burak picked three packages from the proposals: the message flow, personal
colour areas, and the composer and channel header.

## Decision

**Message flow**

1. A line between days: at the first message of each calendar day (in the
   device's time zone), a thin line with the day in small mono capitals:
   "Today · 14 Dec", "Yesterday · 13 Dec", else the date ("8 Dec 2026").
   It is a plain `li` read as the day (a `separator` role would break the
   list, which may hold only list items); it has no `data-message-id`, so
   the arrow keys and F6 (ADR 0086) pass over it.
   Messages by the same person do not group across it.
2. Scroll bars are thin and in the theme's strong border colour, everywhere.
3. With nothing typed and no file added, the Send button stays but quieter:
   the accent's soft tint with the text colour (half opacity, and accent
   text on the tint in the dark theme, failed the contrast check). It is not disabled: Enter on an empty box
   already does nothing.

**Personal colour**

4. Friends opens with the pattern band (ADR 0055) in the friends' own
   colours (`patternColours`): four friends give one colour each, fewer give
   two (their picture's ground and accent); with none, the theme's.
5. A direct conversation starts with a band in the other person's colours
   (the person card's `FigureBand`), their picture over its edge; a group's
   is in the group's own.
6. The user panel has a 3 px strip in the user's colours along its foot,
   like the strip under a community's name (ADR 0072).

**Composer and header**

7. In a community's channels the composer's frame turns the community's
   colour while typing, and the "#" (or speaker) before the channel name
   takes it. Channel titles are a weight heavier.

The community colours are pastels and fail on white (peach about 1.8:1).
On the light theme they are drawn darker and stronger in the same hue,
`oklch(from c 0.55 calc(c * 1.6) h)`, which gives 4.5:1 or more for all
eight; where relative colours are not supported, a mix with the text
colour does it (inside `@supports`, since a custom property cannot fall
back by itself).

## Consequences

- `communityVars` in `ui/colors.ts` gives a community's two colours as CSS
  variables, for the sidebar's stripe and the channel area.
- The scroll and window tests' fake layout gives the day lines no height.
- Tests: `communities/TextChannel.days.test.tsx` (lines, labels, no group
  across midnight, the quiet Send), `ui/colors.test.ts`.
