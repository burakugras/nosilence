# ADR 0054: Keyboard shortcuts

- Status: accepted
- Date: 2026-12-10

## Context

The app had a few keys: Ctrl+K for the quick switcher (ADR 0051), Ctrl+B, I
and U in the message box (ADR 0035), Enter and Escape. Moving between
channels and communities, muting, or editing what one just wrote all took
the mouse.

## Decision

Burak's choices (all as recommended): navigation, messages and voice; a help
list on Ctrl+/ and hints on buttons; fixed keys; only while the app is in
front.

- **Moving around.** Alt+↑/↓: the previous or next channel of the open
  community, in the order of its list (categories included, voice channels'
  chats too). Alt+Shift+↑/↓: the next channel with something unread, and with
  none left in this community, the next community that has. Ctrl+Alt+↑/↓: the
  previous or next community on the rail. All go round at the ends, and do
  nothing while a window (settings, a dialog) is open over the page.
- **Messages.** Typing a letter while nothing has the focus starts a message
  in the open channel. ↑ in an empty box edits the user's last message
  there. Escape in the box (or with nothing focused) marks the channel read:
  the "new" line goes and the view goes to the end; it still cancels a reply
  or a suggestion first.
- **Voice.** Ctrl+Shift+M mutes or unmutes, Ctrl+Shift+D deafens or
  undeafens, in a call or not (they are the user's switches).
- **Showing them.** Ctrl+/ opens a list of every shortcut, grouped, with the
  keys as key caps; the same list is in the user settings ("Keyboard
  shortcuts"). The mute and deafen buttons name their keys in their
  tooltips and in `aria-keyshortcuts`.
- **Fixed.** One list in the code (`shortcuts/keys.ts`) feeds both the
  handlers and the help, so they cannot disagree. On a Mac, Cmd stands for
  Ctrl and the help says ⌘ and ⌥.

## Consequences

- Browsers keep a few of these for themselves in some cases (Chrome's
  Ctrl+Shift+M can open the profile menu); the desktop app has no such
  conflicts.
- Shortcuts that work while the desktop app is in the background (mute
  during a game) need a global shortcut plugin: deferred.
