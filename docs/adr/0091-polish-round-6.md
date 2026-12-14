# ADR 0091: Sixth polish round: longer languages and narrower windows

- Status: accepted
- Date: 2026-12-14

## Context

The earlier rounds toured the app in English at 1280 pixels. Since ADR 0084
it also speaks German and Russian, whose words run longer, and a desktop
window can be narrower. A tour in German and Russian, at 1280 and 1024
pixels, dark and light (120 shots), found:

1. in Appearance, "Фиолетовый" ran out of its colour card into the next:
   the five cards had a fixed fifth of the row each;
2. buttons broke into two lines inside their pill: "Benutzernamen ändern",
   "Изменить имя пользователя", and "Zum Moderator machen" in the members
   table, whose actions column was a fixed 340px;
3. on Friends, in a narrow window, the username card sat right against the
   form's "Send request" button;
4. German said "Sprache" (language) for voice: "Sprache · 8 Plätze";
5. the signed-in devices read "Chrome on Windows" in every language: the
   server keeps the label in English;
6. Bans and Ownership opened with a larger gap than the other pages: an
   empty message slot, and a first heading's own top margin.

The default category names ("Text channels") were in English too, but they
are data: the server names them in the creator's language, and they can be
renamed. Burak chose to fix all six in one round.

## Decision

1. The personal colour cards wrap: one row while the names fit, else onto a
   second, each at most a third of the row so a card alone there does not
   stretch across it. The community colours keep their four columns.
2. An inline form's button keeps its words on one line and goes under the
   field when both do not fit. The members table is one grid with its head
   and rows as subgrids: the actions column is as wide as the widest row's,
   in any language, and the columns still line up. Its pills keep one line.
3. Under the form, the username card has a gap above it.
4. German: "Sprachkanal" for a voice channel (its type, the lobby, the
   shortcut group), "Sprachkanäle" for the Catch up filter, and
   "Textkanäle: 1, Sprachkanäle: 1" for the counts.
5. `accounts/deviceLabel.ts` reads the stored "App on OS" and says it in the
   user's language ("Chrome на Windows", "macOS üzerinde Nosilence
   uygulaması"); "Nosilence app" itself is translated. Labels already stored
   are covered; the server is unchanged.
6. The ban list's message slot shows only when there is a message, and a
   form right under a settings title starts its first heading without a top
   margin.

## Consequences

- German and Russian settings fit at 1024 pixels; English looks as before.
- New tables of members or actions should use the same subgrid, not fixed
  column widths.
- Tests: `accounts/deviceLabel.test.ts`; the tour's shots were checked by
  eye in three languages.
