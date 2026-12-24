# ADR 0036: Channel categories

- Status: accepted
- Date: 2026-12-01

## Context

Channels were shown in two fixed groups, "Text channels" and "Voice channels", and
the owner could only move a channel up or down among those of its kind. A community
with many channels could not group them by topic.

## Decision

Burak's choices: 1A, 2A, 3A, 4A.

**Categories like Discord's (1A).** `channel_categories` (name, position);
`channels.category_id` (nullable). A category holds text and voice channels alike;
channels without one are shown above all categories. A new community starts with a
"Text channels" category holding its text channel and a "Voice channels" category
holding its voice channel, and the migration gave every existing community the same,
so nothing looked different until an owner changed it. Deleting a category keeps its
channels, without a category. At most 50 categories per community.

A new channel goes where it is asked (a category, or none), or else into the category
of the last channel of its kind.

**Arranging in Community settings (2A).** The Channels section shows the whole list:
categories and channels are dragged by a grip, and every move also has a button (up,
down, and a category menu per channel), so it works by keyboard too. Each change saves
the whole order at once (`PUT /communities/:id/layout`: every category id in order,
every channel with its category in order); the server refuses a list that misses or
repeats anything or names another community's category. Dragging in the channel
column itself was not chosen for now; it would use the same layout call.

**Collapsing (3A).** Anyone can collapse a category by its name in the channel
column; it is remembered on that device (`localStorage`). A collapsed category still
shows the open channel, text channels with unread messages or mentions (unless
muted), and voice channels the user is in or someone is in.

**Owner only (4A).** As for channels (ADR 0012): moderators do not change a
community's structure.

## Consequences

- Server: `Communities.Category`, `Communities.Categories` (create, rename, delete,
  `set_layout`); `GET /communities/:id` returns `categories`, and channels carry
  `category_id`. `POST /communities/:id/categories`, `PATCH|DELETE /categories/:id`,
  `PUT /communities/:id/layout`. The older `POST /channels/order` still works for
  installed apps.
- Client: `channelLayout.ts` (groups, moves, collapsed state), `ChannelsSection`,
  the channel column by category, a category choice when creating a channel.
- Overlapping reloads of a community now keep only the latest answer; an older one
  arriving last could undo a change on the owner's screen (found while testing this).
- e2e: `19-categories`.

> Amended by [ADR 0124](0124-community-templates.md) (2026-12-24): this layout is now the "blank" template; a new community can start from others.
