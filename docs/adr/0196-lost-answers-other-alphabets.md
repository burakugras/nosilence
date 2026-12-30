# 0196: Lost answers, other alphabets, and what is told outside

Date: 2026-12-30

## Context

The ninth round of looking for weak places asked what happens when an answer is
lost on its way back, whether names and search work beyond English and Turkish,
and what the server tells people it should not. Each was tried on the running
app or server first. It found:

- **A message was there twice.** The server had saved it, its answer was lost, the
  app said it could not connect, and the user sent it again.
- **Signing up told which addresses are registered** ("has already been taken"),
  against ADR 0003. Asking for a password reset said nothing, but took more than
  twice as long for an address there is.
- **Some words made the server fail** (500): a status of 40 family emoji, an event
  title of 60 hearts, a name with many accents on a letter. The app counts what a
  reader counts, the database counted code points, and one emoji can be ten.
- **A name could look like nothing**: some letters are drawn empty.
- **Search knew the marks of Turkish letters only.** "cafe" did not find "café", and
  a word typed with separate marks was cut in two. Filters for friends did not find
  "İpek" by "ipek", and suggestions after `@` did not open for letters beyond a-z.

Tried and sound: a process that crashes does not write the user it held to the
log; signing in takes as long for an unknown address as for a wrong password.

## Decision

- **The app numbers each message** (`client_id`, a random UUID), and the server saves
  a number once per author, with a unique index. Asked again with the same number,
  it answers with the message there is. So the app may ask again by itself when it
  heard nothing, as it does for reading (ADR 0185). When that fails too, the text
  stays in the box with its number, until it is changed or something is sent.
- **The number is told to nobody.** It is in no answer and no event. One used
  in another channel is refused, not explained.
- **Only the owner of an address learns that it is registered.** Signing up answers
  the same either way; the owner gets an email with a link to set a new password,
  within the limit on emails per address. Emails are sent after the answer, so its
  time says nothing.
- **One place has the rules for words** (`Nosilence.Words`): a length is what a reader
  counts; besides, at most ten characters for each, at most four marks on a letter,
  and something to see. The columns are `text` and have no limit of their own.
- **Marks are ignored in search**, in every alphabet, by the server and the app
  alike. The server cannot check messages, which are sealed: the app that opens
  them removes towers of marks.
- **An account is never written out whole**: inspecting a user shows the id alone.

## Consequences

- Someone who signs up with an address they forgot they had is told to look in
  their email, and finds the way back in there.
- A username that is taken is still said: usernames are public by nature.
- Messages sent before this with a marked letter other than the Turkish ones
  (ä, é, й) are found without the mark only once they are edited.
- Scheduled messages, events and new communities have no number. When their answer
  is lost they can still be made twice; the user sees both in a list.
- The server is updated before the app. A new app with an older server could send
  a message twice when it asks again.
- The change of columns needs a restart of the server: one that runs on meanwhile
  fails once for each query it had prepared.
