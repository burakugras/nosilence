# ADR 0160: A richer profile card

- Status: accepted
- Date: 2026-12-27
- Builds on: ADR 0017 (profile pictures), ADR 0055 and 0068 (generated
  pictures), ADR 0069 (a person's card), ADR 0106 (display name)

## Context

A person's card showed a band and, without a photo, a figure picked from their
id. Nobody could change either, and there was no place to say anything about
oneself beyond a short status.

## Decision

- **A pattern and a colour to choose**, six and eight, in Settings, Profile.
  They apply to the card's band and to the generated round picture wherever it
  shows, so a person looks the same everywhere. A photo still replaces the
  round picture. How the shapes are turned stays with the id. "Back to the
  automatic ones" undoes the choice.
- **It is saved as it is chosen**, one change at a time, the last one last, as
  a community's colour is (ADR 0081).
- **"About me"**: up to 190 characters on at most 6 lines, plain text. It shows
  on the card, below the status.
- **Whoever sees someone's picture sees both**: friends, members of a shared
  community and people in a shared conversation. Anyone else gets 404. Like the
  display name, neither is end-to-end encrypted, and the form says so.
- **The look travels beside the picture's version** in lists of people. The app
  reads it in one place, from every answer, so no list can forget it. The words
  are asked for only when a card opens: they are not sent to everyone who
  merely shares a list with the person.

## Options considered

- **Colour the band only.** Simpler, but the round picture next to it would
  keep other colours.
- **Any colour from a picker.** Many would not keep enough contrast between
  the two tones in light and dark.
- **"About me" for friends only.** Of little use where it helps most: meeting
  someone new in a community.
- **Links and formatting in "about me".** Room for spam on every card.

## Consequences

- Two optional columns on the user; both are part of the data export and go
  with the account.
- A card already open does not follow a change of the words; opening it again
  shows them.
- Found on the way: a scheduled message that had gone could stay above the
  composer. The author's apps were told before the server had committed its
  deletion, and an older, slower list could replace a newer one. They are now
  told after the commit, and only the newest list counts.
