# ADR 0161: Channels and people pinned to the sidebar

- Status: accepted
- Date: 2026-12-27
- Builds on: ADR 0055 (the sidebar), ADR 0018 and 0115 (levels and their
  marks), ADR 0090 (arrow keys in the lists)

## Context

The sidebar shows Home, the communities, and the list of whichever is open. A
friend's conversation, or a channel of another community, was two steps away:
open the place, then the row.

## Decision

- **One "Pinned" list under Home**, there whatever is open below. It holds
  channels of any community and conversations, up to 20. Five rows show and
  the rest scroll; three in a short window. With nothing pinned it is not
  drawn. While it is, the list of communities shows fewer rows in windows up
  to 900 pixels high, so the open place keeps room for its channels.
- **Rows look like the ones they stand for**: a conversation keeps its picture,
  status, typing and call marks; a channel shows its community's name, and its
  unread and mention counts. The place also stays in its own list. A voice
  channel's row opens its room and does not join the call.
- **Pinned from the bell's menu**, of a channel or a conversation. A
  right click on a conversation's row opens the same menu. Taken off there, or
  on the row.
- **The user's own order**: dragged, or moved with Shift and the arrow keys.
- **Kept with the account**, so every device shows the same list. The server
  learns which places are pinned, which are places the user is in anyway; no
  one else is told. The list is part of the data export and goes with the
  account.
- **Counts have one source at a time.** The community on screen counts its own
  channels, and the pinned rows show those counts. For other communities they
  come with the list and grow with new messages.

## Options considered

- **At the top of each place's own list.** Simpler, but another community's
  channel is still two steps away.
- **A strip of round icons.** Takes the least room, but the names show only on
  hover, and two channels of one community look alike.
- **Kept on the device.** The server would learn nothing, but every device
  would need its own pinning, and clearing the browser would lose it.

## Consequences

- A place the user left is hidden, not forgotten: back in it, the pin is there
  again.
- Renaming, changing or deleting a channel tells those who pinned it.
