# ADR 0159: A picture for a community

- Status: accepted
- Date: 2026-12-27
- Builds on: ADR 0017 (profile pictures), ADR 0055 and 0072 (the mark and its
  colour), ADR 0077 (an invite shows its community)

## Context

A community had a mark of four shapes in two colours, one of eight. Two
communities could look alike in the list, and none could show its own logo.

## Decision

- **The owner chooses a picture** in the community's settings, Overview: a
  photo is placed in a square and zoomed, as a profile picture is in its
  circle. The app redraws it as a 256x256 WebP, so nothing else in the file
  (a place, a camera) leaves the device. The server takes only a small still
  WebP.
- **A square with round corners**, so it is not taken for a person. It stands
  in place of the mark in the community list, the lobby, Catch up, the quick
  switcher and on invites. Without a picture the mark stays. The colour still
  paints the lobby and the channel list.
- **Members see it, and anyone with a working invite.** Like the name, it is
  not end-to-end encrypted; the settings say so. The invite's preview carries
  the picture itself: an address of its own would have needed the invite's
  token in it, and tokens stay out of addresses. Anyone else gets 404.
- **Changes reach every member at once**, the way a new colour does.
- **Versions are never used twice.** Apps keep a picture for long by its
  version. Profile and webhook pictures counted from 1 again after a removal,
  so a new picture could show the first one from the browser's cache. All
  three now take the time as the version.

## Options considered

- **The mark's leaf shape** for the picture. The app's own, but it cuts the
  corners of a logo.
- **A square with a strip in the community's colours.** Crowded at the size
  of the list.
- **Members only, or sealed with the community's key.** The server would not
  see it, but an invite could not show it, and a new member would see the mark
  until the key arrives.

## Consequences

- The picture is in a table of its own, deleted with the community.
- The invite preview can be some 340 KB larger; it stays limited per address.
- Found on the way: Escape closed "Create or join" and the quick switcher
  only while their field had the focus. It now closes them from anywhere.
