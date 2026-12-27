# ADR 0164: A phone layout

- Status: accepted
- Date: 2026-12-28
- Builds on: ADR 0016 (app layout), ADR 0054 (shortcuts), ADR 0055 (lobby),
  ADR 0161 (pins), ADR 0163 (small stage)

## Context

Opened on a phone, the app was its narrow window: a drawer for the channels,
seven icons that cut the channel's name short, a message box of three rows with
a hint about Shift+Enter, and nine small icons on a message that only a mouse
could bring up.

## Decision

- **Only where the screen is narrow and touched** (`ui/phone.ts`: no hover, a
  coarse pointer, and at most 560 px wide, or 480 px high on its side). A
  narrow window on a computer keeps its layout. `data-phone` and `data-touch`
  on `<html>` carry it to `phone.css`, the one place for its styles.
- **Four tabs at the bottom**: Home, Communities, Inbox, You. A list and a page
  are never beside each other; an open chat hides the tabs. "Communities" opens
  the last one visited, the others in a strip above its channels.
- **The lists have an address**, `?view=list`, `inbox` or `you`, so the
  system's Back works. The arrow at the top goes to the page's list: back in
  the history if the user came from it, otherwise in the page's place, so the
  two never send the user round in a circle. Wide windows ignore `view`.
- **The call** is one line above the tabs, also in a chat: back to its page,
  the microphone, leave. "You" has the whole voice panel.
- **The header** has the name and "More": the same buttons, as a list from the
  bottom with their names (`ToolSheet`). Starting a call stays outside.
- **A finger held on a message** (450 ms) opens what can be done with it: the
  quick reactions, then every action with its name, and "Copy the text", as
  text can no longer be selected by touch there. Held on a channel, its
  notifications and pinning.
- **The message box is one line**: "+" (files, poll, group, GIF, send later),
  the text, emoji, and the microphone, which becomes Send once there is text.
  Enter makes a new line on a touched screen.
- Popovers come from the bottom, settings and side panels fill the screen.
  Sharing the screen is not offered where the browser cannot do it.

## Options considered

- **The drawer kept, made larger.** The least work, but everything stays two
  touches away and behind an icon.
- **A rail of communities at the left**, as in Discord's older app: takes a
  fifth of the width on every list.
- **Swiping a message** for reply, or a "⋯" on each: the first is hard to find
  and collides with the system's own gesture, the second adds noise to every
  line.
- **By width alone**, without asking for touch: narrow desktop windows would
  have lost the pointer's layout for one with larger, slower menus.
- **A native app.** Later, if ever; this layout is what it would show.

## Consequences

- One set of components: a new button in a header or message bar appears in the
  phone's list by itself, as long as it has an `aria-label`.
- A new page needs `menuButton` in its header, which is the arrow there.
- Holding is not visible: the help says so. A screen reader's user reaches the
  same actions with its own long press.
- Tried with Chromium's touch emulation, and only begun on a real iPhone
  (`tools/phone`). There the keyboard lies over the page and pushed the header
  away: the app now ends above it (`keepAboveKeyboard`), not yet confirmed on
  the phone.
