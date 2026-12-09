# ADR 0051: Quick switcher

- Status: accepted
- Date: 2026-12-09

## Context

With many communities, reaching a channel takes two clicks and some
scanning of the rail; reaching a person, more. Keyboard users want to type
where they want to go.

## Decision

Burak's choices: 1A, 2A, 3A, 4A.

1. **What it finds (1A).** The user's communities, every channel in them
   (text and voice), their direct and group conversations, and friends they
   have no conversation with yet. `#` keeps only channels, `@` only people.
   Message text is not searched: that is the search box's job (ADR 0025).
   The server lists the channels with their unread and mention counts in one
   request (`GET /api/places`); conversations and friends come from what the
   app already loads.
2. **Before typing (2A).** Unread places first (mentions, then other unread;
   a direct or group message counts as a mention), then the places visited
   last. The visits are kept per account in this device's local storage, as
   addresses only, ten at most.
3. **Matching (3A).** The letters typed must appear in order, not side by
   side ("gnrl" finds "general"); case and Turkish letters do not matter.
   A name that starts with what was typed comes first, then one where a word
   does, then one that contains it, then scattered letters; a recent or
   unread place wins a tie. The matched letters are shown in the accent
   colour.
4. **Opening it (4A).** Ctrl+K (Cmd+K on a Mac) anywhere, again to close; a
   "Find a channel or person" field in Home's header and a search icon in a
   community's header, for those who do not know the shortcut. Arrows move,
   Enter opens, Escape closes. A friend without a conversation gets one on
   Enter. A voice channel opens its chat; it does not join the call, so the
   microphone never turns on by surprise.

## Consequences

- The Home header no longer says "Home"; the rail's Home button still does.
- Opening the switcher costs a request for the places and one for the
  friends; they are fresh each time, so no store has to follow channel
  changes.
- Recent places stay on the device: a new device starts with an empty list.
