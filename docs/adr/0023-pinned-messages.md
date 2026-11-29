# ADR 0023: Pinned messages

- Status: accepted
- Date: 2026-11-29

## Context

Burak asked for pinned messages: a way to keep important messages (rules, dates,
addresses) easy to find in a channel or conversation. Two choices: who may pin, and
where the pinned messages show.

## Decision

**Who (1A).** In a community, moderators and the owner (`:pin_message` in the policy),
as with deleting others' messages: a busy channel's pins stay meaningful. In a
conversation, any member who may still write there (a block ends it, ADR 0015).

**Where (1B-A, then Burak after testing: always in sight).** A bar under the header,
above the messages, stays put while the messages scroll. It shows one pinned message
(author and first line), the latest pinned first, with a mark for each pinned message
on its left; a click scrolls to that message (loading older pages as replies do,
ADR 0021) and the bar moves on to the next one. It also moves on by itself every 5 s
(Burak), held while the pointer or the focus is on it; a click restarts the wait. A
pinned message carries a small pin after its time (in the gutter on a grouped line).
Channels without pins have no bar. A
pin button in the header also opens a panel with all of them (author, time, up to
three lines); those who may pin can unpin there. "Pin" / "Unpin" is in each message's
toolbar for them.

**Limit (Burak: five).** At most 5 pinned per channel or conversation, so the bar stays
a short list; the 6th is refused with "unpin one first".

**Storage.** `pinned_at` on messages and conversation messages (null when not pinned),
with a partial index for the panel's query. A pin change goes out as the message's
usual update event (`message_updated`, `dm_updated`) carrying `pinned`, so every open
view and panel follows without a new event.

## Consequences

- `Messaging.pin/3`, `list_pinned/2`, `set_pin/4`; `Social.pin/3`, `list_pinned/2`.
- `GET /channels/:id/pins`, `PUT|DELETE /messages/:id/pin`, and the same for
  conversations.
- Deleting a pinned message removes it from the panel too.
