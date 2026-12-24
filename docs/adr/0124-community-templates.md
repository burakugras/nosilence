# ADR 0124: Community templates

- Status: accepted
- Date: 2026-12-24
- Amends: [ADR 0036](0036-channel-categories.md) (every new community started with
  one text and one voice channel)

## Context

Burak's third idea: a welcome screen for new members, and templates for
new communities. He split it in two (this is the first part; the welcome
screen follows) and chose four ready templates: a gaming group, a study
group, friends and a blank one.

Until now, every new community started with "Text channels" (#general)
and "Voice channels" (General), named in the owner's language (ADR 0084).
An owner then made the rest by hand.

## Decision

**On the server.** `Communities.Templates` holds four layouts: categories,
each with its channels (kind, name, and a capacity or the default). Names
are gettext strings, made in the owner's language like before.

| Template | Text channels | Voice channels |
| --- | --- | --- |
| `blank` | general | General |
| `gaming` | general, looking-for-group, clips-and-screenshots | Game room, Squad 1 (5), Squad 2 (5) |
| `study` | general, resources, questions | Focus room, Break room |
| `friends` | general, photos, plans | Hangout, Movie night |

`POST /api/communities` takes an optional `template`; without one it is
`blank`, the layout as before. An unknown template is a 422 on `template`
and makes nothing. Everything is made in one transaction, as before.

The gaming group's first room is "Game room", not "Lobby": the
community's own page is already called the lobby (ADR 0055).

**In the app.** "Create or join" (ADR 0057) shows, once a name is typed,
four cards under the Create row in a radio group ("Start from"): an icon
on a pattern colour, the name, and the channels it starts with. ↑ and ↓
in the field move between them (the hint row says so), a click picks
one, and Enter makes the community. Blank is chosen first. An invite link
shows no cards.

The welcome text and rules a template could draft wait for the welcome
screen (part two), where the community gets them.

## Consequences

- A new community can start ready for its use in one step; everything
  stays editable in Community settings → Channels.
- The default is unchanged, so scripts and tests that make communities
  without a template see the same layout.
- More templates are a layout and its strings each.

> Note (2026-12-24): the templates now also draft a welcome text and rules ([ADR 0125](0125-welcome-screen.md)).
