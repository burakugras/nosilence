# ADR 0068: Generated pictures, names in mentions, fuller empty pages, small motions

- Status: accepted
- Date: 2026-12-12

## Context

The design tour after ADR 0067 found the app correct but flat in four places:

- Everyone without a picture had the same head-and-shoulders figure (ADR 0055).
  Only its two colours changed, so a channel looked like one person.
- A mention showed the username it was written with (`@e2e_a_mx3uf7yr_7`), not
  the name shown everywhere else.
- Several pages left most of their room empty: the friends page beside a short
  list, the profile settings (one picture and a name), and Catch up with nothing
  new.
- Nothing moved when something happened: a message arriving, a reaction, a
  person joining a voice room.

## Decision

- **Generated pictures.** A person without a picture gets a flat pattern made
  from their id: one of the eight colour pairs as background and shape colour,
  an accent from another pair, one of six layouts (sun over a hill, a split
  with a dot, two quarter circles, bands, a ring and a dot, a half moon over a
  bar), turned one of four ways. That gives 1,344 looks. The id is hashed with
  FNV-1a so colour, layout and turn vary independently. Abstract shapes, not
  figures, as the design notes ask.
- **Mentions by display name.** The text still holds `@username`. A mention of
  someone the channel knows shows `@Display Name`, with the written
  `@username` as its tooltip. `@everyone`, `@here` and unknown names stay as
  written.
- **Fuller pages:**
  - **Friends.** Beside the add form sits a card with the user's own
    `@username`, a Copy button and up to five friends' pictures. It goes under
    the form when the page is narrower than 760 px.
  - **Profile.** The settings show a profile card, "How others see you": a band
    of the user's pattern in round tiles, the picture over its edge, the display
    name, the username and the status text.
  - **Catch up.** With nothing new, three tiles offer a way on: find a channel
    or person (opens the quick switcher), add a friend, create or join.
- **Small motions,** only under `prefers-reduced-motion: no-preference`:
  - A message that arrives while the channel is open, the user's own included,
    slides up 6 px and fades in over 220 ms. The channel marks these by id, so
    messages loaded with the page, or older ones loaded later, do not move.
  - A reaction's count ticks up when it changes, and the user's own reaction
    pops when added.
  - A person appearing in a voice room's list or on its stage scales in.

## Consequences

- Client only, with no new dependencies. Uploaded pictures are unchanged.
- The pattern is decorative (`aria-hidden`), as the figure was. The name next
  to it still says who it is.
- Copying a message copies the display name of a mention, not the username.
  The sent text is unchanged.
- The e2e helper `say()` waits for the longest part of the text without a
  mention, since the mention now reads differently on screen.
