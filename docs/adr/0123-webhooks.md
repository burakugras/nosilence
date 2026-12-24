# ADR 0123: Webhooks

- Status: accepted
- Date: 2026-12-24
- Amends: [ADR 0030](0030-encrypted-channel-messages.md) (every channel
  message sealed): a webhook's posts are not

## Context

Burak's sixth idea, after reminders, scheduled messages and edit history:
let outside services (a build server, a bot, a feed) post into a text
channel. Other chat apps do this with a webhook: a secret link the service
sends JSON to.

A service has no member's app, so it cannot seal a message with the
community's key (ADR 0030). Either the server reads what it is sent, or
there are no webhooks.

Burak chose:

- Webhook posts are stored as sent, not end-to-end encrypted, and say so
  on every post. Members' messages stay sealed.
- A Discord-like body, a subset: `content`, `username`, and the first card
  of `embeds` (title, description, link, colour). Existing services can
  post with little or no change.
- The owner and the moderators make them, with a name and a picture. The
  link is shown once; the server keeps a hash. "New link" retires the old
  one at once.
- Up to 10 per channel; 30 posts a minute each.
- No mentions: `@everyone` and `<@id>` are plain text. Links and
  formatting still work.

## Decision

**A webhook** is a row in `webhooks`: its channel, who made it, a name (up
to 80 characters), an optional picture (WebP, checked as profile pictures
are, ADR 0017) and the SHA-256 of a 32-byte random secret. The new
permission `manage_webhooks` is the owner's and the moderators'. Making,
renewing and deleting one goes into the moderation log (`webhook`, with
the change, the name and the channel).

**Posting.** `POST /api/hooks/:id/:secret`, outside the session pipeline:
JSON only (as every state-changing request, so a cross-site form cannot
post), no cookie, the secret is the key. It is compared in constant time;
a wrong, renewed or deleted link is 404, like one that never existed. The
body is checked: text up to the message limit, a name of its own for this
post (else the webhook's), the first card's title (256), description
(2000), an http(s) link (others are left out, not followed) and a colour
(0 to 0xFFFFFF). Text or a card is needed. `?wait=true` answers with the
message's id; otherwise 204, as Discord does.

**The message.** A row in `messages` with `encryption = 'webhook'`, the
text as sent in `content`, no key version, the webhook, the name it
posted with and its card. The `messages_encryption` check allows exactly
two shapes: sealed (`community` with a key version) or a webhook's (no key
version, a name). Its payload has `text` instead of `ciphertext`, which the
app already shows as is (a call's line, ADR 0110), plus `webhook` (id,
name, picture version) and `embed`. Deleting the webhook keeps its posts,
under the name they came with.

**Notifications.** A webhook's post is told as any message at the "all
messages" level, by the webhook's name. It never mentions, so it is never
in the inbox.

**In the app.**

- The post shows the webhook's name, its picture (or a generated pattern),
  a "Webhook" badge and "not end-to-end encrypted" beside it. Posts group
  by the name they came with.
- The card has its colour on the left edge, the title as a link (opened in
  a new tab, without a referrer) and the description.
- Community settings → Webhooks (owner and moderators): a text channel,
  its webhooks (name, last post), a name to make one. The link shows once,
  with Copy. Each row renames in place, changes or removes the picture,
  makes a new link (asked first) or deletes (asked first; posts stay).
- The moderation log says who made, renewed or deleted which webhook.

## Consequences

- Services can post to Nosilence with the body they already send to other
  apps, in the subset above.
- The server can read webhook posts. Every post says so, and the settings
  say it before a webhook is made. Members' messages are unchanged.
- Webhook posts are not in search: search runs on sealed fingerprints
  (ADR 0025, 0030), and a webhook's post has none. They can be replied to,
  reacted to, pinned, saved and deleted by moderators like any message;
  they cannot be edited.
- Not done: more than one card, card fields, images, buttons, threads,
  editing or deleting a post through the link, and bots that read. These
  wait until someone needs them.
