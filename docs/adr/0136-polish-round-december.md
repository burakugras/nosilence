# ADR 0136: A polish round: keys at once, link previews, layout

- Status: accepted
- Date: 2026-12-24
- Builds on: [ADR 0051](0051-quick-switcher.md) (the quick switcher),
  [ADR 0041](0041-link-previews.md) (link previews)

## Context

Burak listed what he noticed using the app. This record covers the fixes;
the help he asked for is [ADR 0137](0137-help.md).

## Decision

**The quick switcher answers at once.** Arrows pressed as soon as Ctrl+K
opened did nothing until the field was clicked. The field had the focus; the
list did not yet exist: each opening loaded every channel and friend before
showing a row, so the first keys found nothing to move between. Now:

- the last list is kept, so the switcher opens full; every opening loads it
  again behind;
- it is loaded once soon after signing in, so the first opening is full too;
- keys pressed before a list has come (arrows, Enter) are done once it has.

**Link previews, tried on real sites.** Twelve links were tried through the
app (GitHub, YouTube, Wikipedia in two languages, BBC, Reddit, X, Steam,
Hürriyet, MDN, a picture). Three failed:

- *YouTube* puts its card's tags after 830 KB of script; a page was read up
  to 512 KB. It is now read up to the end of its head, at most 2 MB, on the
  server and in the desktop app.
- *A link with letters outside ASCII* (`tr.wikipedia.org/wiki/İstanbul`) was
  refused by the server's URL check. The app now sends it as the network
  wants it (`%C4%B0stanbul`, a name in other scripts as punycode).
- *A link to a picture* had no page to read. A link ending in `.png`, `.jpg`,
  `.gif` or `.webp` now gets a card of its own: the file's name, its site and
  the picture.

A page that shows its tags only to a browser running its script (Reddit, X)
gave a card that said nothing but the site's name ("Reddit"). Such a card,
without a line or a picture, is now left out.

**Smaller fixes.**

- *New event:* the sections were headed What, Where, When, which read oddly
  above their fields (Turkish "NE" above "Başlık"). They are now Event,
  Location, Time and Details in every language.
- *The community list* has a 4 px gap between rows instead of 2 px (six rows
  still fit exactly).
- *Community settings, Channels:* every row's category list has one width,
  and rows without the announcement switch keep its place, so the buttons
  line up in columns. The new category's field is as wide as the new
  channel's.
- *Members and roles:* "Add friend" shows only for people who are not
  friends yet and not already asked; for someone who asked, "Accept friend
  request" (as the person card).
- *Statistics:* each chart and list sits in a light frame, as the tiles.

## Consequences

- The switcher may show a channel list a moment old; it is replaced as soon
  as the new one comes.
- Reading a page to the end of its head can take up to 2 MB per preview, at
  the same rate limit (20 a minute).
- Previews still need the page's tags without its script: Reddit and X give
  none, as before, but now no empty card either.
