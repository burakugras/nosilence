# ADR 0055: Visual identity

- Status: accepted (all three stages done)
- Date: 2026-12-10

## Context

Nosilence looked like a clean copy of Discord: a rail of round community
icons, a channel list, the chat and a members column, in Discord-like greys
and blurple. Burak wants a look of its own. After a round of concepts
(warm, geometric, gamer, arcade, pixel, lounge, and blends of them), he chose
"12c": a calm interface on a tinted page, the content on large rounded cards,
one brand colour (violet), and the colour living in a band of shapes at the
top of a community, inspired by the products he liked (Headspace, Cycle,
Tines) without copying any of them.

## Decision

Burak's choices: three stages, but the end result is the concept itself and
must not look like the old design; fonts under the SIL OFL are allowed
(the only exception to "CC0 or public domain" assets); two themes, Violet
(light) and Indigo Night (dark), following the system; the rail of round
icons goes, for a single sidebar. No feature is lost on the way: every
stage runs the whole end-to-end suite and is checked on screen in both
themes.

**Stage 1: the foundation.**

- **Colours.** Violet: page `#F5F3FA`, cards white, ink `#231F33`, accent
  `#5B3FD0`. Indigo Night: page `#120F24`, cards `#1B1733`, text `#EEEBFA`,
  accent `#9B87FF` (dark text on it). Pattern colours for both themes are
  tokens too (`--pattern-1` … `--pattern-4`), for the band in stage 2.
- **Type.** Bricolage Grotesque for headings, Inter for text, JetBrains Mono
  for small uppercase labels (section titles, card labels, key caps).
  Bundled with the app (`@fontsource/*` 5.3.0): no request leaves for fonts,
  and they work offline.
- **Shape.** The page is tinted; the main column, the members column and the
  search results are rounded cards (24 px) with a 12 px gutter. Buttons are
  pills; fields and cards rounder.
- **People without a picture** get a figure (head and shoulders) in two
  tones of their colour instead of an initial. (Replaced by a generated
  pattern in ADR 0068.)
- Pages lay out by the width of the main card (a container query), not the
  window's, so a panel opening beside them (the inbox) stacks the home page
  instead of crushing it.

**Stage 2: the layout.**

- **No rail.** The round community icons are gone. The sidebar starts with
  the brand, Home (with the count of direct messages and friend requests),
  every community with its mark (four shapes in two colours picked by its
  id; mentions as a count, other unread as a dot, muted ones faded) and
  "Create or join". The list scrolls in its own part, six rows at a time,
  and keeps the open community in sight (also when a narrow window opens
  the sidebar as a drawer). Below it, the community's or Home's own column,
  as before. The navigation keeps its name and its links their labels.
- **The lobby.** A community opens on its lobby (`/c/:id`; a channel is
  `/c/:id/:channel`, as before). A band of circles in the theme's pattern
  colours, the accent one breathing (still for those who ask for reduced motion), with the
  community's mark, name, members and how many are in voice. Over the band,
  the room with the most people: who is there (speaking ringed), Open chat
  and Join room; with nobody in voice, the first room, "Quiet". Below, every
  voice room (live count, or seats; Join), every text channel (mentions or
  unread) and the next three events. The page's tools (members, search,
  inbox, saved) are in its header like a channel's. "Lobby" heads the
  channel list.

  > Note (2026-12-24): the band's quiet circles were two near-background
  > greys, which blended into the theme (Burak's report). They are now two
  > shades of the accent mixed with the background (22% and 38%), in every
  > band (lobby, Home, sign-in).

- Joining a voice channel is one hook (`useJoinVoice`), for the channel list
  and the lobby.

**Stage 3: the signature touches.**

- **Colours to choose.** Besides the mode (system, light, dark), a colour:
  Violet (the default; dark is Indigo Night), Ocean (dark: Deep Teal),
  Matcha and Peach, each with a light and a dark version. Kept on the device
  (`nosilence.tone`), applied as `data-tone` on `<html>`; every token is
  overridden, the pattern's colours too. The settings show both as cards:
  the mode with a small window of the page and a card, the colour with its
  four swatches.
- **Home** starts with the pattern band and a greeting for the time of day.
  The band is one component (`PatternBand`) for Home and the lobby.
- **Fields.** Selects draw their own chevron in the theme's colour; fields
  get an accent ring when focused; groups of choices sit on a soft rounded
  card instead of a grey frame.

**Polish after use (Burak's notes).** The illustrations of ADR 0048 are
gone (they did not fit): no scene behind pages, and an empty place shows a
small mark of four shapes in the pattern's colours above its words. A
message's tools are a small bar of icons with their names as tooltips,
reporting and deleting set apart in red. Members and roles is a table
(member, role tag, actions: icons, the role step, and the steps against a
member in red after a thin line). Deleting or leaving a community is a calm
row with an outlined red button. The moderation log gives each entry an
icon in its colour (red for removals and bans, amber for timeouts, violet
for reports), the sentence left-aligned and the time and reason below.

**The community header** is its name (with its menu) and the quick
switcher; the bell beside it, with its list of the last notifications (ADR
0019), is gone (Burak: it cluttered the name). Notification levels stay in
the name's menu and on each channel; mentions are in the Inbox (ADR 0049).
The server's recent-notifications endpoint went with it. In the
sidebar the Lobby row, what is on now and Events stand a little apart, so a
selected row's background does not touch the live strip's.

**Signed out.** The sign-in, register, password and confirm pages are the
form on one side (the brand above it, Google first at full width, then "or
with email") and the pattern band on the other, with a card saying what
Nosilence is. Narrow windows keep the form under a strip of the band.

## Consequences

- `--bg-page`, `--font-display`, `--font-mono`, `--radius-xl`,
  `--radius-pill`, `--accent-soft`, `--pattern-*` and `--gutter` join the
  tokens; the old ones keep their names, so every screen moved at once.
- The fonts add about 540 KB to the build (every script, the weights
  used); a browser downloads only what a page needs, about 350 KB for Latin
  and Latin Extended (Turkish).
- Opening a community no longer opens its first text channel; links that
  name a channel still open it.
