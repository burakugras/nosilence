# e2e

End-to-end checks of Nosilence in real Chrome, with two signed-in users (A and B)
on the running development stack (ADR 0028). Run it before every pull request.

| Scenario | What it checks |
|---|---|
| messages | A's message reaches B live; edit shows "(edited)"; B's reply quotes it; delete removes it for B |
| typing | B's typing shows to A and goes once B stops |
| pins | the bar for B, its rotation, the marked message, the limit of 5 with its reason, the list jumping to a message |
| search | Turkish letters and case folded, word starts, `from:@`, opening a result |
| attachments | a 3000×2000 PNG arrives as at most 2048 px WebP, the store holds only encrypted bytes, B sees the picture and downloads a text file intact |
| voice | an end-to-end encrypted call; each hears the other (decrypted speech); Mute silences; B's volume of A (200 %) and "Mute for me" |
| screen share | LIVE, B watching (the video plays), who watches, quality changed live, stop |
| layout | the voice and user panels do not move on any frame while switching communities; the bell's list opens at its final height |
| community rename | B sees the new name at once, in the header and the rail |
| direct messages | a direct message arrives with Home's unread count |
| username | at most once a week: a second change is refused and the settings say when it opens |
| encryption | the server holds only ciphertext; a member who joins later reads the history once a member's app gives them the key; after a removal, new messages go with a new key |
| encrypted conversations | a direct message and a group hold only ciphertext; someone added to the group reads its history; a removal changes the key; search across conversations finds a message |
| old messages | a pinned message and a search result more than a page back open with their surroundings in one request; a new message meanwhile shows "New messages · Jump to present", which brings the latest back |
| friend requests | a request counts on Home and on the Friends row, live, and accepting clears both; sending one does not move the list below the form |
| moderation | a timeout leaves the member reading only (no message box, voice and writing refused) and can end early; a ban deletes their last hour of messages from open pages and an invite cannot bring them back; the log tells what happened; unbanned, the invite works |
| formatting | Ctrl+B wraps the selection; marks become a quote, italic, code, a spoiler (hidden until selected) and a code block for the other person; a link opens in a new tab with no way back to the app |
| categories | the owner adds a category, drags a voice channel into it, moves it up and takes a channel out of every category; the member sees the new order live, collapses a category (kept after a reload), and a collapsed category still shows a channel with something new |
| voice-chat | a voice channel's chat opens without joining, counts unread for the other member, and stays open when they join the call |
| emoji | the owner adds an emoji in the settings (name from the file); the member finds it with ":" and sends it in a sentence and alone (drawn large); the owner reacts with it; a skin tone and the composer's emoji button put a toned 👍 at the caret; deleting the emoji takes its reaction away |
| polls | the poll dialog refuses one option; a one-answer poll arrives live, a vote moves and the counts follow on both sides, hovering shows who voted; polls have no Edit; ending it stops the votes and marks the leaders; in a direct conversation a several-answer poll takes both answers and Remove vote |
| threads | B starts a thread on A's message and replies in the side panel; the reply stays out of the channel and A, who follows it, sees one new; replies arrive live both ways; the header's Threads list opens it; stopping following ends the count; search opens a reply in its thread; deleting the first message keeps the thread |
| link-previews | A's link gets a card in the composer (the site answered by a made-up page) and goes sealed with a small picture; B sees the card and picture without asking anything about the link, not as a file; a card taken off is not sent; a link to this machine gets none; the setting turns cards off; in a direct conversation too |
| gifs | A adds a GIF from the device to the favorites and sends it with a click; B sees it playing, stars it and sends it back from the favorites, which stay after a reload and mark the sent copy; with less motion asked a GIF stands still with a mark and plays when pointed at; the setting stops GIFs; in a direct conversation too |
| save-forward | B saves A's message with a picture, finds it in the saved panel from the friends page (with its channel and community) and opens it; it stays saved after a reload; B forwards it with a note to the conversation with A and the voice chat: the copy carries the picture, says Forwarded and where from, the note follows, and A opens the original from it; the deleted original leaves the saved list |
| camera | the camera is off on joining; A turns it on and sees themselves mirrored on their card; B sees A's card unmirrored at a small layer, clicks it and gets it large above the chat at a bigger layer; A turns it off and it goes for B; the voice settings preview the camera |
| events | the owner plans an event in the voice channel; the member sees it arrive, cannot create one and says they are interested, which the owner sees; started early, the member's channel column shows it now with Join, which joins the channel; ended, it goes; one somewhere else is created and deleted |
| voice messages | Escape cancels a recording; A records the fake microphone's speech, listens and sends; B sees a player with 48 bars that follow the speech and its length, plays it, changes the speed and moves in it with a click on the waveform; in a direct conversation too |
| account keys | the password is never sent; the server's escrow gives back the same keys (ADR 0032); a second device signing in gets the same keys, matching the server's public key; signing out removes them there only |

Both users sign in through the sign-in page, as people do, which also opens their
account keys (ADR 0029). Each worker makes two fresh communities (A owns them, B is a member) and deletes them at
the end, so a run never depends on what an earlier one left. The accounts are
made once and kept in `state.json` and `state-<worker>.json` (ignored by Git).

## Run

Start the development stack first: Docker services (`docker compose up -d` in
`infra/`) and `mix phx.server` in `server/`. The run builds and serves the client
itself (`npm install` in `client/` once). Then:

```powershell
cd tools/e2e
npm install
npm test                          # every scenario, about 3.5 minutes
node run.mjs --only voice,pins    # scenarios whose name contains a word
node run.mjs --headful            # watch the browsers
node run.mjs --keep               # keep the run's communities
node run.mjs --workers 1          # one at a time (3 without it)
```

Each worker has its own browser and its own two accounts, and takes the next
scenario when it is done with one, the longest of the last run first
(`durations.json`, ignored by Git; ADR 0156). A scenario can run beside any other
and after any other: it makes what it needs and does not count on what another
left. Do not run other heavy work (the unit tests, a build) beside it: things then
take longer than the scenarios wait.

A failing scenario prints why and leaves screenshots of both pages in `results/`;
the exit code is 1. The microphone is spoken English (Windows text-to-speech, made
once in the temp folder); screen capture is Chrome's fake screen.

Options through the environment: `E2E_APP` (the app's address as the
server knows it, which Chrome opens the run's own client for; default
`http://127.0.0.1:5173`),
`E2E_API` (Phoenix, for the development mailbox; default `http://127.0.0.1:4000`),
`E2E_CHROME` (the Chrome executable).

## Accessibility

The `accessibility` scenario runs [axe-core](https://github.com/dequelabs/axe-core)
(4.14.1, MPL-2.0, development only) inside the page on the main screens, against
WCAG 2.2 level A and AA. Catch up, a text channel, the first settings section and
the sign-in page are checked in all eight looks (light and dark, four colours).
On failure, `results/accessibility.txt` lists every broken rule with its element
(ADR 0059). `lib/a11y.mjs` has `axeViolations(page)` for other scenarios.
