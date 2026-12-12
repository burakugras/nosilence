# ADR 0065: Community stickers

- Status: accepted
- Date: 2026-12-12

## Context

A community could have its own emoji (ADR 0038) and members could send GIFs kept
on their device (ADR 0042), but there was no larger picture that belongs to the
community and that anyone in it can send with one click. Burak asked for
community stickers. Like emoji, a sticker's picture and name must stay unreadable
to the server (ADR 0027, ADR 0030).

## Decision

Burak's choices: all four recommended options.

1. **Stored like community emoji.** The same `community_emoji` table, with a new
   `kind` column (`"emoji"` or `"sticker"`, default `"emoji"`) and an index on
   `(community_id, kind)`. The picture is encrypted with a new key (AES-GCM) and
   put in the store through a presigned link. Its name and key are sealed with the
   community key (`where = "sticker:<id>"`). The API is
   `/api/communities/:id/stickers` (list, upload, finish, rename by finishing
   again, delete), behind the same `:manage_emoji` policy. Changes broadcast
   `stickers_changed`. Every member's app reloads the list on that event and
   after reconnecting.
2. **Moving stickers allowed.** A still picture (PNG, JPEG, still WebP) is drawn
   again as a PNG of at most 320 px a side, which also drops whatever else the
   file carried. A GIF, an animated PNG (an `acTL` chunk) or an animated WebP (an
   `ANIM` chunk) is kept as it is. At most 30 stickers per community and 512 KB
   for the encrypted picture (each kind counts on its own, so emoji keep their 50).
   A moving sticker follows "Play GIFs automatically" and reduced motion like a
   GIF: it stands on its first frame and moves while pointed at. It carries no
   "GIF" mark.
3. **Owner and moderators manage them,** in a new Stickers section of the
   community settings: add (picture and a name of up to 40 characters, taken from
   the file name), rename, delete. The name is the picture's alt text.
4. **Only in their own community.** The GIF picker gets two tabs, GIFs and
   Stickers, in community channels and voice-channel chats. Direct messages and
   groups keep the GIF picker as it was. A sticker is sent as a message of its own.
   Only its id goes inside the sealed message (`s` in the sealed JSON), and the
   server sees nothing new. The message draws the sticker whole inside a 160 px
   square. A sticker that was deleted shows "Sticker removed". Sticker messages
   cannot be edited or forwarded (the picture belongs to the community).
   Replies, pins, the inbox, saved messages, Catch up and notifications say
   "Sticker" or "Sent a sticker".

## Consequences

- No change to messages on the server: an old app opens a sticker message as an
  empty one.
- Deleting a sticker leaves its messages, which then say it was removed. A
  sticker is not a reaction (`c:<id>` reactions accept only emoji).
- A moving sticker is sent as the file the moderator chose (up to 512 KB). A still
  one is redrawn, so it is usually much smaller.
- Tests: server (kinds kept apart, limits, a sticker is no reaction, the event on
  delete); client (names, animation detection, the sealed id round trip, the
  picker tab only in communities, sending and drawing, no edit); an end-to-end
  scenario (`45-stickers`: add in settings, send from the tab, both see it,
  delete shows "Sticker removed").
