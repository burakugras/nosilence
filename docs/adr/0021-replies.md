# ADR 0021: Replies

- Status: accepted
- Date: 2026-11-29

## Context

Burak asked for replies as in WhatsApp and Discord: a message that shows which message
it answers. Two choices: whether a reply notifies the author of the original, and what
happens when the original is not loaded.

## Decision

**What it looks like.** "Reply" in a message's toolbar opens a bar above the composer
("Replying to Ayşe ×"; Escape gives up). The reply shows, above its header, a quote of
the original: a curve from the author's picture, the original's author and first line.
Clicking the quote scrolls to the original and lights it up; a deleted original shows
"Original message was deleted". The same in channels and conversations. A reply always
starts a new group (its header shows), and the list stays at the end when the bar opens,
so the message being answered stays in sight.

**Notification (Burak: 1B, but notified).** No switch in the bar; the author of the
original is always notified, like a mention: the server adds them to the reply's
mentions, unless it is the replier themself, they are no longer there, or they blocked
the replier (dropped without a trace, as any mention, ADR 0019).

**Far back (2A).** If the original is not loaded, the app loads older pages, at most
five (250 messages), then says it is too far back.

**Storage.** Only `reply_to_id` is stored (messages and conversation messages), with no
foreign key on purpose: a deleted original leaves the reply pointing at it, so the app
can say it was deleted. The quote is built when messages are read (one query per page),
from the original as it is now; once text is end-to-end encrypted the app builds it from
its own copy of the original.

## Consequences

- `Messaging.reply_target/4`, `notify_replied/4`, `with_reply_previews/2`; `reply_to` in
  message payloads; `reply_to` accepted when sending.
- A reply can only answer a message of the same channel or conversation.
