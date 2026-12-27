# ADR 0162: A media gallery for a channel or conversation

- Status: accepted
- Date: 2026-12-27
- Builds on: ADR 0027 (files), ADR 0030 and 0031 (sealed messages), ADR 0092
  (one panel on the right), ADR 0113 (the picture window)

## Context

A picture or a document sent some weeks ago could only be found by scrolling.
Search does not help: it looks at words, and a file's name is sealed. The
server knows which messages carry files, and nothing about the files: their
names, types and keys are inside the ciphertext.

## Decision

- **A picture button in the header** of a channel, a voice channel's chat and a
  conversation opens "Media and files" on the right, in the members column's
  place, one panel at a time. Going to another channel shows that one's.
- **Two tabs.** Media: pictures and videos, three in a row, by month. Files:
  the rest as a list, with who sent each and when. Voice messages, stickers and
  the pictures of link cards are left out.
- **The server pages the messages with files**, the newest first, threads'
  replies included, for whoever may read them (`GET /api/channels/:id/files`
  and `/api/conversations/:id/files`). It learns nothing new: the app opens the
  messages and sorts the files itself. A page goes on from a message's `seq`,
  so it also works when that message was deleted. A partial index holds only
  messages with files.
- **As little is fetched as can be seen.** A picture is fetched and decrypted
  when it comes near the visible part. A video shows its size, and is fetched
  when opened.
- **The end of the list loads more by itself**, but a tab that finds nothing in
  four pages waits for a click: the server cannot say what a page will hold.
- **Pictures and videos open in the picture window**, which steps through all
  that are loaded, says who sent each, and has "Show in chat".
- It follows what is sent and deleted while open. In a narrow window, where it
  lies over the chat, it closes when it leads to a message.

## Options considered

- **A large window over the page**, or **a tab in the messages' place.** Bigger
  pictures, but the chat goes out of sight and moving between the two is
  harder.
- **Telling the server each file's kind**, so that it could page pictures only.
  Quicker, but it would learn who sends pictures and who documents.
- **Small versions of pictures, sent along.** Would save fetching pictures of up
  to 2048 px for small squares; every picture would take a second upload, and
  those sent so far have none. Left for when the traffic shows a need.

## Consequences

- In a channel with many documents and few pictures, finding an old picture
  takes several requests.
- The links to files hold for an hour, as in the chat. Pictures not yet fetched
  after that show "Could not open" until the panel is opened again.
- The faint text colour of three themes is a little stronger: on the tint of
  unread or pointed-at messages it was just under 4.5:1.
