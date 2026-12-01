# ADR 0035: Message formatting and links

- Status: accepted
- Date: 2026-12-01

## Context

Messages were plain text with highlighted mentions. Web addresses could not be
clicked, and there was no way to mark code, emphasis or a spoiler.

## Decision

Burak's choices: 1A, 2A, 3A, 4B.

**A Discord-like set, our own parser (1A).** `communities/format.ts` turns a message
into blocks and inline nodes; `MessageText` draws them as React elements. The text is
never read as HTML, so a message cannot inject markup. No new dependency.

- Blocks: ```` ``` ```` code blocks (an optional language name on the first line;
  nothing inside is formatted) and quotes (lines starting with `> `).
- Inline: `` `code` ``, `||spoiler||`, `**bold**`, `__underline__`, `*italic*` or
  `_italic_` (only at word edges, so `snake_case_names` stay), `~~strike~~`. Marks
  nest; an unclosed mark stays as typed; `\*` shows a mark as it is.
- Mentions are found in the text parts, so they work inside formatting but not in
  code.
- A spoiler hides its text until it is clicked (or Enter or Space).

**Links (2A).** Only `http` and `https` addresses become links, and only as the
address itself: there is no `[text](address)`, so what one sees is where one goes.
A trailing full stop or comma is not part of the address; a closing bracket is only
when the address opened one. On the web a link opens in a new tab without access back
to the app (`noopener`); on the desktop the app's `open_link` command opens it in the
system browser and refuses anything that is not a web address.

**No colouring in code blocks (3A).** A monospace block that scrolls sideways.

**Shortcuts (4B).** Ctrl+B, Ctrl+I and Ctrl+U wrap the selection in the message box
and the edit box (and unwrap it when it is already wrapped).

**Previews** (a reply's quote, pins, search results, the bell, desktop notifications)
show the text without its marks, and a spoiler as "(spoiler)", so a notification does
not give it away.

**Not included:** link previews (a title and picture card). Fetching one would show
the reader's address to the linked site, or the message to our server; it needs its
own decision.

## Consequences

- Client: `communities/format.ts` (`parseMessage`, `plainText`, `formatShortcut`),
  `communities/MessageText.tsx`, `openLink` in `platform/`. Desktop: `open_link`.
- Search is unchanged: words are split at anything that is not a letter or a digit,
  so marks do not get in the way; a spoiler's words are found like any other.
- e2e: `18-formatting`.
