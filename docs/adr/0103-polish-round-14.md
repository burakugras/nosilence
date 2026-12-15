# ADR 0103: Fourteenth polish round: in a call, and settings by keyboard

- Status: accepted
- Date: 2026-12-15

## Context

This round covered, in both themes:

- a call: the channel while connected, the room, the room's chat, sharing
  a screen, and watching it from a text channel;
- the settings windows, the quick switcher and dialogs, used with the
  keyboard only.

Most of it held up. Focus rings show, Escape returns the focus to the
button that opened a window, and the quick switcher works with the
arrows. Three things did not:

1. In both settings windows, each of the ten to fourteen sections was its
   own Tab stop, and the arrow keys did nothing. Reaching a section's
   content took up to fourteen presses of Tab. The side lists already
   work as one stop with arrows (ADR 0090).
2. The gear always opened the settings at Voice and video, wherever the
   user had last been.
3. A screen watched from a text channel sat at the very top of the main
   column, above the channel's header. The header (name, search, buttons)
   moved to the middle of the page.

Burak chose all three.

## Decision

1. **The sections are one Tab stop.** `SettingsModal` uses the side lists'
   keys (`useListKeys`):
   - ↑/↓ and Home/End move between sections, and Enter opens one.
   - The open section is the stop and takes the focus when the window
     opens.
2. **Settings open where they were left**, for the session:
   - `openUserSettings()` without a section reopens the last one, Voice
     and video the first time.
   - `openCommunitySettings` remembers per community. The community
     menu's "Community settings" falls back to Overview for the owner
     and Members for others.
   - Links to a given section (Security, Privacy, Invites) still open
     that section.
3. **The stream goes under the header.**
   - `StreamSlot` gives each page a place right under its header: the
     text channel (not a thread's panel), the lobby and plain pages.
   - `addStreamSlot` keeps them in a stack. The latest page's place is
     used, and the main column's own place is only the fallback.
   - Dragging the bar under the stream still shares that page's column
     between the stream and the chat.

## Consequences

- Tests:
  - the arrow keys and the single stop in `SettingsModal`;
  - the remembered sections;
  - the choice of stream place;
  - `62-keyboard` now moves through the settings with the arrows and
    reopens them where they were left.
- In a voice room the order is now: header, stream, the room's cards,
  then the chat.
- Tests reset the remembered sections after each test
  (`forgetSettingsSections`).
