# ADR 0095: Tenth polish round: running a community

- Status: accepted
- Date: 2026-12-14

## Context

This round went through the settings few people see but owners use: every
community settings section, the user's profile, notifications, security and
account, the event form and invites, in both themes. Four things stood out:

1. empty lists said little and looked unfinished: "Nothing yet." as a plain
   line in the moderation log, "Nobody is banned." the same, nothing at all
   under the emoji, sticker and sound forms, and on Channels an empty
   "Without a category" box with "No channels" in it;
2. on Channels every row carried "↑ ↓ Rename Delete" in words, the deletes
   in red: a long list of red;
3. deleting an account showed, per owned community, three selects in a row
   ("Delete it ▾ — ▾ — ▾") with no visible labels: it was not clear they are
   the first, second and third member to offer the community to;
4. choosing a picture or a sound for the community showed only its file
   name until it was added.

Burak chose all four.

## Decision

1. **Empty lists** use the app's empty state (ADR 0055) in a small, dashed
   frame (`.empty-state.compact`) where the rows will go: "Nothing yet.",
   "Nobody is banned.", "Emoji you add show here." (and stickers, sounds).
   The group without a category shows only with channels in it. While a
   channel is dragged and that group is empty, a dashed "Drop a channel here
   to take it out of its category" waits at the end of the list, like "Move
   to the end" for categories: shown at the top, it pushed every row down
   under the pointer mid-drag (the e2e drag into a category missed). A
   channel can also leave its category with its category select.
2. **Row tools.** Rename and delete on a category or channel row are small
   icon buttons (pencil, bin) named for the row ("Rename general", "Delete
   general", also as a tooltip); a delete turns red only when pointed at or
   focused. The arrows stay.
3. **Hand-over choices.** Each select has a small mono label above it
   ("Choice 1", 2, 3); the empty option reads "Nobody: delete it" for the
   first and "Nobody" for the others; under them, what will happen in words:
   "It will be deleted for everyone." or "Offered in this order: Cem → Ayşe."
   The community's name is above its choices, not beside them.
4. **Preview before adding.** `FilePick` takes `preview`: a picture shows on
   a 96 px tile, a sound gets a "Play the sound" button (Stop while it
   plays). The file is shown from a local link kept per file, as link-card
   drafts are; nothing is sent until "Add".

## Consequences

- `ui/FilePick.tsx` can preview; emoji, stickers and sounds use it.
- Tests: `accounts/AccountPage.test.tsx` checks the outcome line. e2e
  `19-categories` still moves a channel out of its category with the
  select; the group appears once it has a channel.
