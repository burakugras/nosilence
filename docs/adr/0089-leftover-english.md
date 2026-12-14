# ADR 0089: Leftover English and names in Catch up

- Status: accepted
- Date: 2026-12-14

## Context

ADR 0084 moved the app's words into translated word files, and each polish
round since found a few strings that had been missed. A scan of the client
for words built in code found:

1. "member"/"members" on the account page's community list;
2. "vote"/"votes" under a poll option;
3. "Sticker", "Voice message" and "Attachment" in a reply's preview;
4. "Deleted user" in the threads panel;
5. the errors shown when a picture cannot become an emoji or a sticker, and
   when a file cannot become a community sound.

Separately, Catch up's previews showed a mention as `@username`, while the
message itself shows the person's display name (ADR 0068).

## Decision

1. Each string above gets a key in the four word files (English, Turkish,
   German, Russian), with plural forms where a number goes with it
   (`voteCount`; `memberCount` from ADR 0088). The picture and sound errors
   are built with `t` where they are thrown, so the message shown is already
   in the user's language; `SoundTooShort` stays a class so the caller can
   tell it from other failures.
2. `namesForMentions(text, people)` in `communities/mentions.ts` uses the
   same `splitMentions` as the message text and replaces each `@username`
   of a known person with `@Display Name`; anything else, an e-mail address
   included, stays as written. Catch up calls it only for messages that have
   mentions, with the conversation's members or the community's member list
   (a failed member request leaves the text as it was).
3. `i18n/hardcoded.test.ts` scans the source (not tests or word files) for
   the two shapes these slips took: `=== 1 ? 'word' : 'words'` and a number
   followed by an English word in a template string. It fails on the code as
   it was before this change.

## Consequences

- The strings above follow the chosen language.
- A Catch up preview reads like the message it comes from.
- The guard test catches the common way of building an English plural; it
  cannot catch every English word, so new screens still need a look in a
  second language.
- A community preview with mentions asks for the member list once per
  refresh; the list is small, and messages without mentions skip it.
