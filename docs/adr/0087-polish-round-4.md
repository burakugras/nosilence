# ADR 0087: Fourth polish round

- Status: accepted
- Date: 2026-12-14

## Context

A screenshot tour of every screen (47 shots, dark and light) found two kinds
of rough edges:

- **controls left raw or misaligned**: the browser's own file field, the
  notification settings, uneven gaps under settings titles, an empty panel
  touching its header line;
- **details that were wrong or missing**: a "leave" arrow on Delete
  community, a person's friendship shown like one more action on their card,
  no way to copy a new invite link, inline code lost on a hovered message,
  and Catch up cards marked by a coloured shape that said nothing about
  whose or where they were.

Options were to do the first group, both in one round, or both in two
rounds. Burak chose both in one round.

## Decision

- **File field** (`ui/FilePick.tsx`): the emoji, sticker and sound uploads
  show a "Choose a file" button and the chosen file's name, in the app's
  language. The real input lies over the button, so its label, focus and
  click are unchanged.
- **Notification settings** use the setting rows of the privacy page
  (ADR 0075): a name with a quieter line under it, in place of long labels
  with parentheses. A setting that cannot change now (the text, while
  notifications are off) is dimmed. The two volume rows share columns, so
  their sliders line up; "Sounds" is a section title like the others.
- **Settings pages** laid out as a grid no longer add the heading's and
  paragraphs' own margins to the gap: no page opens with a hole under its
  title.
- **Small empty states** in side panels (saved, pins, inbox, search, events)
  keep space above them.
- **Delete community** shows a bin; Leave keeps its arrow.
- **Person card:** "Friends" or "Friend request sent" sits with the status
  under the name, not in the list of actions.
- **Invites:** a new link has a Copy link button. The list says each link is
  shown only once: the server keeps only its SHA-256 (ADR 0005), so an
  old link cannot be shown again.
- **Inline code** has a thin border as well as its tint, so it stays visible
  on a hovered row.
- **Catch up cards** start with the community's mark, or the other person's
  picture in a direct message; group chats keep the plain shape.

## Consequences

- New words in four languages: `ui.chooseFile`, `ui.noFileChosen`,
  `communities.copyLink`, `linkCopied`, `invitesShownOnce`, and the
  notification rows' names and hints (the old long labels are gone).
- `ToggleRow` takes `disabled`.
- Tests: `ui/polishRound4.test.tsx` (file field, notification rows, invite
  copy), Catch up marks in `home/catchUp.test.tsx`, the friendship line in
  `social/personCard.test.tsx`.
