# ADR 0122: Edit history

- Status: accepted
- Date: 2026-12-24
- Amends: [ADR 0012](0012-community-management.md) (editing kept only an "(edited)" mark)

## Context

Burak's second idea: see what an edited message said before. Until now an
edit replaced the ciphertext and kept nothing (ADR 0012, option 3A, after
ADR 0009's "keep as little as possible"). A message could be changed after
people answered it, and nobody could tell what changed: not even its
author, nor the moderators looking at a dispute.

Burak chose:

- Earlier versions are seen by the author and by those who may delete
  anyone's messages (owner and moderators). In a conversation, by the
  author only. Members see only "(edited)".
- They stay as long as the message: deleting it deletes them.
- Three edits per message, as before: at most three earlier versions.

## Decision

**Kept sealed.** A row in `message_versions` per edit: the message (a
channel or a conversation message, exactly one), the ciphertext and key
version it had, when that version was written and when an edit replaced
it. The server cannot read them, as it cannot read the message. They are
not searchable: the blind index stays the message's own.

**One step.** `Nosilence.EditHistory.edit/5` locks the message row, keeps
its version and writes the edit in one transaction, while fewer than three
edits were made. This replaces the single `UPDATE` that counted edits:
the lock still stops two edits at once from both passing the limit.
Neither statement goes to the query log.

**Gone with the message.** The rows go with it (`ON DELETE CASCADE`). A
thread's first message that is emptied instead of deleted (ADR 0040)
forgets its versions too: it says nothing any more, before or now.

**API.** `GET /api/messages/:id/history` (the author, or a member with
`delete_any_message`) and `GET /api/conversation-messages/:id/history`
(the author). Each returns the versions oldest first; others get `403`.

**In the app.**

- For those who may see it, "(edited)" becomes a quiet button (the same
  faint mark, dotted underline). It opens "Edit history" beside it: "Now"
  with the edit's time, then each earlier version newest first, with
  when it was written.
- Each version is opened here with its own key version. One this device
  cannot open says so.
- A message edited before this change has fewer versions than edits: "Edits
  made before the history existed were not kept."
- A line says who can see earlier versions.
- The panel takes focus when it opens, so Escape closes it and gives focus
  back to "(edited)".

## Consequences

- An edit is no longer a way to take words back from the people who may
  see the history. Deleting the message still is.
- More is kept than before, at most three ciphertexts per message, and only
  for as long as the message.
- A moderator sees what a member wrote before editing, which helps with
  reports (ADR 0053 keeps reported content separately).
