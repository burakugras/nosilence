# 0180: The app in German and Russian, read through

Date: 2026-12-29

Builds on [ADR 0141](0141-turkish-polish.md) (the same round for Turkish).

## Context

All German and Russian texts were read side by side, then the screens were
measured in both languages at 1366 x 641 and 1280 x 900: texts that are cut,
run past their box or take a second line where English takes one.

- On a laptop the lobby's card of an empty room showed "О." for its name:
  "Присоединиться" took the room and lay over the words.
- Texts were built from pieces that do not join: a voice channel's message box
  said "Сообщение в Чат Общий" (in Turkish "Genel sohbeti kanalına mesaj"),
  and a monthly event "второй среда".
- The end of a status text read "delete after: today".
- Some words were wrong: "Der Ton wird mitgeteilt" (the sound is *announced*),
  "Ключ у" before a number, the game settings addressing the reader as "ты".
- One thing had several names: Communities and Communitys, Inhaber and
  Eigentümer, Sperre and Bann, Whiteboard and Tafel, two names for two-step
  verification, and help texts naming settings sections that do not exist.
- A room joined before keeps its raw name ("General") in the members column.

## Decision

- Whole strings for whole phrases: `messageVoiceChat`. The status text's end
  reads "delete by itself: after 1 hour, at the end of the day".
- An ordinal takes its weekday's gender through i18next's `context`
  (`nth_second_female`). Only Russian has these forms; the others fall back to
  the plain one, and the languages test knows the suffix.
- Entering a voice room is "Войти" everywhere, joining a community "Вступить".
  Taking someone out of a community is "Исключить", not "Удалить".
- One name for each thing: Communitys (as Duden writes it), Eigentümer, Bann,
  Whiteboard, Zwei-Faktor-Authentifizierung, Töne. Russian always says "вы".
- The Russian call identity is "Ключ для звонков": "идентичность" is a word of
  sociology, and the identity is a key.
- Short names where a place is narrow: "Name und Privatsphäre", "Имя и
  приватность", "Auto-Moderation".
- `shownName` also names the call's room (`callPlace`, the column's tab, the
  "calls you" card). An event's three times stand on one line even when a
  label takes two.

## Consequences

- The scenario `106-german-russian` checks the lobby's card, the event's
  times, the settings' sections and the room's name in both languages on a
  laptop's screen.
- The server's own texts (e-mails, starting channels) were not part of this
  round.
- The wording was not read by a native speaker. That is worth doing before a
  release.
