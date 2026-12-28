# 0172: A friend in full beside the friends

Date: 2026-12-28

Builds on ADR 0168 (people first) and ADR 0160 (a person's card).

## Context

Friends was a page of cards (ADR 0168). What is known of a friend was spread
out: their words on a card in conversations, the last message in the
conversation, the rarer actions in a menu on each card. Burak wanted the cards
together with the "board" layout he had seen beside them, where the person
chosen shows in full. He also found the search field and the bar of a friend
request much too long for what they hold.

## Decision

- **Cards as before, the chosen friend on the right**: their picture large,
  what they are doing with Join, the last message, "about me", the communities
  both are in, and at the end remove and block. The menu on each card is gone.
- A click anywhere on a card but its buttons chooses; the keyboard has the
  name. Join and Message stay on the card, one click away.
- The first friend shows until one is chosen. From then on, who comes and goes
  does not change who is looked at.
- **No room beside** (the page under 860 pixels): the same opens over the card.
- **Friends who are away are small**, a picture and a name. The rest is a
  click away.
- **A request is a tinted card** before the friends, with Accept and Decline.
  From five on, three show and one more card opens the others.
- The search field is as long as a name needs, with "Add a friend" next to
  it, both on the left.
- **The server tells the communities in common** as ids, with the "about me"
  that is asked for when someone is shown. Names and pictures come from the
  user's own list. Both are members there and see each other already, so
  nothing new is told. The same people may ask as for the picture.
- The last message is opened on the device, as on Home, and is not marked read.

## Options considered

Burak saw them as a page to click through.

- **Those in one voice room together in one card**: one Join for a room, but
  he wanted each person to have their own card.
- **A request as a short bar above, or in the side**: the bar leaves a hole
  beside it and pushes the cards down; in the side it stands over someone
  else's details, and has no place in a narrow window.

## Consequences

- Choosing someone asks the server for their words and for the newest messages
  of the conversation with them.
- Messaging a friend who is away takes two clicks.
- The scenario "friend side" checks all of it, "settings and forms" that
  remove and block are there.
