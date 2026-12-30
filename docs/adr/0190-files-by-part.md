# 0190: A file for each part

Date: 2026-12-30

## Context

Two files had grown with every feature. `client/src/index.css` held all the
app's styles in 16,011 lines, and `communities/TextChannel.tsx` everything a
place with messages does in 3,201: one component of about 2,200 lines with some
40 pieces of state. Changing one thing meant finding it first, and the linter gave
up on the component: it had nothing to say about it, and had a lot to say as
soon as it was in pieces.

## Decision

**Styles** are in `client/src/styles/`, 63 files named after what they style.
`index.css` only lists them. The rules were cut, not moved: read in the order of
that list, they are the old file, and the built CSS is the same to the byte. The
order counts, since the later of two equally strong rules wins. That is why Home,
for one, has two files at different places in the list.

**A place with messages** is in `communities/channel/`; `TextChannel.tsx` brings
the parts together:

- `useHistory`, `useLatestPage`, `useLiveMessages`, `useJumps`: which messages
  are loaded, and what changes them.
- `useReadersPlace`, `useReadPosition`: where the reader is, what is new to them,
  and what the server is told.
- `useThreadList`, `usePins`.
- `MessageRow` with `MessageTools`, `MessageBody`, `EditBox`, `Reactions` and
  `ReplyQuote`; `useRowActions` is what they call.
- `Composer` with `useSending`, `useSuggestions`, `useLinkDraft`,
  `AddToMessage` and `Suggestions`.
- `messageApi`: what a place must be able to do. A module that only needs this
  type no longer imports the component.

The hooks are called in the order their effects had in the one component, as
some measure the list after others have changed it.

Alternatives:

- _CSS modules, or styles beside each component._ Names could no longer clash,
  but every class in the app, its tests and `phone.css` would change, and with
  it the order the rules rely on. It can still be done for one part at a time.
- _A store for each open channel in place of hooks._ Easier to test without
  drawing; a rewrite of the part most used, for no gain a user would notice.
- _Leave them._ Costs a little with every change.

## Consequences

- Nothing looks or works differently, but for one fix: the notice on sending a
  poll in slow mode was in English in every language.
- A new style goes in the file of its part. A new file goes to the end of the
  list, unless its rules must give way to others.
- Someone typing now draws only the composer again, not the whole channel.
- The large files left are the server's `social.ex`, `messaging.ex` and
  `communities.ex` (900 to 1,200 lines) and `VoiceRoom.tsx` (950).
