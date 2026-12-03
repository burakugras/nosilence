# ADR 0038: Community emoji, skin tones and emoji in the composer

- Status: accepted
- Date: 2026-12-03

## Context

ADR 0017 left community emoji and skin tones until after the MVP; reactions were
the only place to pick an emoji, and a message's emoji had to come from the system's
own keyboard. Burak asked for community emoji and for emoji in the chat composer.
Messages and attachments are sealed with the community key (ADR 0027, ADR 0032), so
an emoji's picture and name should not be readable by the server either.

## Decision

Burak's choices: 1A, 2A, 3A, 4A, 5A.

1. **Stored like an attachment (1A).** The app draws the picture again as a
   128 × 128 PNG (the whole picture inside, which also drops whatever else the
   file carried), encrypts it with a new key (AES-GCM, as attachments) and puts it
   in the store through a presigned link. Its name and that key are sealed with
   the community key (`sealMessage`, `where = "emoji:<id>"`). The server keeps
   `community_emoji`: an id, the community, who added it, the encrypted size and
   the sealed text; it never sees the name or the picture. An upload not finished
   within an hour is removed by the retention job.
2. **Owner and moderators manage them (2A),** in a new Emoji section of the
   community settings (`:manage_emoji` policy): add (picture and name, the name
   taken from the file name), rename, delete. At most 50 per community, 64 KB for
   the encrypted picture. No animated pictures: a GIF becomes its first frame.
   Names are 2-32 of `a-z`, `0-9` and `_`, unique in the community (checked by
   the app, as the server cannot read them).
3. **Only in their own community (3A).** In a message an emoji is `<:name:id>`
   inside the sealed text; the composer shows and takes `:name:`, and
   `:name:` becomes `<:name:id>` when sending or saving an edit, only for the
   community's own names. As a reaction it is `c:<id>`; the server accepts it only
   for an emoji of the message's community, and deleting the emoji deletes its
   reactions. An unknown id (deleted, or from elsewhere) shows as `:name:` text in
   a message and is hidden as a reaction. Every member's app reloads the list on an
   `emoji_changed` event.
4. **One skin tone for all (4A).** A hand in the picker chooses one of six tones;
   every emoji that takes a tone (249 in Unicode 12.0) is shown and sent in it.
   The choice is kept on the device (`nosilence.skinTone`). The server accepts the
   toned emoji too (`priv/emoji.txt`, generated as before).
5. **Emoji in the composer (5A),** in channels, voice channel chats and
   conversations: an emoji button next to the attachment button opens the same
   picker (community emoji in their own tab, first) and puts the emoji at the caret;
   typing `:` and two letters suggests emoji (the community's first, then names
   that start with the word), picked with Enter or Tab as mentions are. A message of
   only emoji (at most 10) is drawn large.

Emoji newer than Unicode 12.0 stay deferred: Windows 10 cannot draw them.

## Consequences

- New: `Nosilence.CommunityEmoji`, the migration `community_emoji`,
  `CommunityEmojiController`; on the client `communities/customEmoji.ts` (store,
  drawing, sealing), `communities/customEmojiText.ts` (text forms, without keys),
  `communities/EmojiSection.tsx`, `communities/emojiSuggest.ts`,
  `ui/CustomEmojiImage.tsx`, `ui/skinTone.ts` and `ui/emojiList.ts`.
- Deleting a community deletes its emoji pictures from the store.
- The picture is decrypted once per session for each emoji, like an attachment's
  preview; the list is fetched when a community opens and after a reconnect.
- Found while testing: picking a suggestion set the caret one frame later, so keys
  typed right after it could land before the inserted text. The caret is now set
  as soon as the new text is drawn (`flushSync`), for mentions too.
- In a conversation (direct or group) there are no community emoji; the picker
  shows only Unicode emoji there.
