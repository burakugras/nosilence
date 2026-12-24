# ADR 0041: Link previews

- Status: accepted (fetching and picture links: [ADR 0136](0136-polish-round-december.md))
- Date: 2026-12-03

## Context

A link alone says little; a card with the page's title, a line about it and a
small picture tells the reader what it is before they open it. ADR 0035 left
previews for their own decision: someone has to fetch the page, and in an
end-to-end encrypted app (ADR 0030, 0031) that choice decides who learns the
link. If readers' apps fetched it, every reader's address would reach the
site (anyone could track who read a message by sending a link). If the server
fetched it for every message, it would learn the links inside sealed messages.

## Decision

Burak's choices: 1A, 2A, 3A, 4A, 5A, 6A.

1. **The sender's app makes the card (1A).** The desktop app fetches the page
   itself (`preview_page`, `preview_image` in `desktop/src/preview.rs`). A
   browser may not read other sites (CORS), so the web app asks the server
   (`POST /api/link-preview/page`, `/image`), which fetches it then and keeps
   nothing; the link is filtered from the logs. The app reads the card from the
   start of the page (Open Graph or Twitter tags, else the page's title and
   description) and seals it into the message (`l` next to `t`). Readers never
   touch the site; the server never sees a link in a message.
2. **The picture goes as an encrypted file (2A).** The sender's app fetches the
   page's picture, makes it at most 400 px (WebP, a GIF stands still) and sends
   it like a file (ADR 0027); the card holds its key. It is not listed with the
   message's files.
3. **One card, for the first `https` link (3A),** outside code and spoilers.
4. **The sender decides (4A).** The card shows above the composer a moment
   after a link is typed and can be taken off (✕); a card still being made
   when the message is sent is left out rather than waited for. "Make previews
   for links I send" (Privacy, on by default, kept on the device) turns them
   off. An edit keeps the card while the text still has its link.
5. **Everywhere (5A):** channels, voice channels' chats, threads, direct and
   group conversations.
6. **Cards only (6A):** no players in the chat (a video's player would tell
   its site who reads); the link opens in the browser.

**Safety of fetching**, the same in both places: only `https` on the default
port, without user info; the host is resolved and refused if any of its
addresses is private, local or reserved, and the connection goes to the
checked address (the server connects to that IP, naming the host for TLS; the
desktop app's resolver refuses such names), so a link cannot reach the user's
or the server's own network, also not by changing its DNS between the check
and the connection; at most 3 redirects, each checked again; certificates are
verified; a page is read up to the end of its head or 2 MB (512 KB until
ADR 0136), a picture up to 3 MB (only PNG, JPEG,
GIF, WebP); 5 s to connect, 10 s in all. The server allows 20 fetches a
minute per user.

## Consequences

- Server: `Nosilence.LinkPreviews` (Mint, no new dependency) and
  `LinkPreviewController`; `link_preview` rate limit; `url` filtered from logs.
- Desktop: `reqwest` and `rustls` as direct dependencies, the versions the
  updater already uses (no new crates).
- Client: `links/preview.ts` (finding the link, reading the card, the
  picture, the setting) and `links/LinkCard.tsx`.
- Sites whose certificate chain the system cannot verify get no card
  (example.com on Windows, at the time of writing): verification is not
  loosened for previews.
