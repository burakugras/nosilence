# ADR 0158: A comfortable fit: drafts, text size, compact messages, columns

- Status: accepted
- Date: 2026-12-27
- Builds on: [ADR 0157](0157-long-words-and-small-windows.md); ADR 0063-0064
  (design tokens)

## Context

- A half-written message was lost on a visit to another channel.
- The app had one text size and one message layout for every pair of eyes and
  every screen.
- The channel list and an open thread had one width, however long the names.

## Decision

- **Drafts** are kept per channel, conversation and thread: the text, the
  message being answered and the files picked. They live **in memory only**.
  Closing or reloading the app, or signing out, forgets them. A place with a
  draft has a pencil in the sidebar, also when its category is folded; the
  open one has none, as its own box shows the draft. An answer to a message
  that is deleted meanwhile stays as an ordinary message.
- **Text size** (Settings, Appearance): Small, Normal, Large, Larger (0.93, 1,
  1.13 and 1.27 times). It scales the text tokens. Fixed widths that hold
  words (the settings' sections, forms, the volume and sound panels, the
  channel list where the window has room) grow with it.
- **Messages**: Roomy (as before) or Compact, the same layout with a small
  picture and less room between the lines.
- **Columns**: the edge of the channel list (220 to 400 px) and of a thread
  (320 to 800 px) can be dragged. It is a `separator` for the keyboard and
  screen readers: arrows move it, Home and End go to the limits, Enter or a
  double click gives the usual width back. The window's own limits still win:
  a small window never loses its messages to a wide list.
- Size, layout and widths are kept on the device, not in the account: they
  belong to a screen.

## Options considered

- **Drafts on disk, encrypted, or synced through the server.** They would
  survive a restart. But unsent words would then lie on a disk or a server
  that has no need of them. Memory only was chosen.
- **Compact without pictures** (one line per message, as in IRC). Denser, but
  who wrote what is harder to see. The small picture stays.
- **Browser zoom instead of a text size.** It enlarges every box too, and the
  window soon counts as a narrow one.

## Consequences

- Every new text must use a text token, or it stays small.
- A new fixed width that holds words should be multiplied by `--text-scale`.
- Checked by script at the Larger size over the app's screens, in four
  languages and four window sizes. This also fixed the new group page, which
  ran past a 420 px window, and the call's row of buttons there.
