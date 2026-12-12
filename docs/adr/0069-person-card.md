# ADR 0069: A person's card

- Status: accepted
- Date: 2026-12-12

## Context

A person's card opened only from the members column (ADR 0016). It was a
small menu under a 48 px picture. In a channel or a conversation, a name and
a mention could not be clicked, so seeing who someone is, messaging them or
adding them meant finding them in the members column first. The card also
offered "Add friend" to people who were already friends.

## Decision

- **One card, everywhere a person is named.** In community channels, threads,
  direct messages and group chats, an author's name opens their card, and so
  do their picture and a highlighted mention. The members column opens the
  same card.
  - In a community, the card is the member card, with the member's role and
    what the user may do as owner or moderator.
  - Elsewhere, or for someone who has left, a plain card offers Message and
    Block. On the user's own card it offers "Edit profile" instead.
- **The head of the card** matches the profile card (ADR 0068): a band of the
  person's pattern in round tiles, a 72 px picture with status over its edge,
  display name, `@username`, the status (with role) and the status text.
- **The friend action shows what is:**
  - "Friends" when already friends.
  - "Friend request sent" when the user already sent one.
  - "Accept friend request" when they sent one to the user.
  - "Add friend" otherwise.

  The friends store now keeps these per person, loaded with the list it
  already fetched.
- **Keyboard and screen readers:** the name is the button in the tab order.
  The picture is a second target for the pointer only (`tabindex=-1`,
  `aria-hidden`).
- **Popovers opened below an anchor open upwards** when there is no room
  below and there is room above, so a card never covers the name it came
  from.

## Consequences

- Client only. No new requests: the card uses the member list, the
  conversation's members and the friends list already loaded.
- Outside a community, a status shows only for friends, because only their
  presence is known there.
