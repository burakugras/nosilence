# ADR 0141: The app in Turkish, read through

- Status: accepted
- Date: 2026-12-25
- Builds on: [ADR 0091](0091-polish-round-6.md) (long languages)

## Context

A polish round with an account in Türkçe went through the channel, its
message tools, threads, the poll and event dialogs, the menus, both
settings dialogs, the lobby, Catch up, friends, the inbox and a call. Most
of it read well. What did not:

- Two strings were built from pieces that do not join in every language.
  The new channel form said "Diğer text kanallarıyla" (the channel kind went
  in as the code's word, `text`). A thread's composer said "bu başlık
  kanalına mesaj" and a direct conversation's "E2E B kanalına mesaj", the
  channel phrasing around a thread or a person; German ("Nachricht an dieser
  Thread") and Russian ("Сообщение в эта ветка") were wrong the same way.
- Wording: "Sese bağlanıldı", "Seslide geçen süre", "@sen" in the
  notification levels, and the text channel kind called both "Metin" and
  "Yazı".
- The statistics said "+1 katıldı, −0 ayrıldı".
- The add category button had small type (its row set `--text-s` for both
  the field and the button), and in Turkish the change username button did
  not fit beside its field, which kept its own width.

## Decision

- Whole strings for whole phrases: `withTheOtherTextChannels` and
  `withTheOtherVoiceChannels`; `messageThisThread` and `messageConversation`.
  `TextChannel` takes the composer's full label (`composerLabel`); a
  channel's is still "Message #general".
- Turkish: "Sese bağlandın", "Seste geçen süre", "Senden bahsedilince,
  @everyone ve @here"; the text channel kind is "Metin" everywhere.
- `cameAndWent()` leaves out a part that is nought; with nobody coming or
  going it says so.
- The add category row keeps the usual type size; the username field gives
  way (`flex: 1 1 9rem`) so its button fits beside it, and goes below only
  when even that is not enough.

## Consequences

- The scenario `81-turkish` uses an account of its own in Türkçe, so the
  other scenarios keep English. It checks the thread and direct composers,
  the channel kind, the voice panel, the statistics, the username row and
  the add category button.
- Native date and time fields follow the browser's or the system's
  language, not the app's: in an English browser the event dialog shows
  12/25/2026 and 06:00 PM in a Turkish app. They are left as they are.
