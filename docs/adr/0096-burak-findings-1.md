# ADR 0096: Sign-out start, GIF picker, member search, starting names

- Status: accepted
- Date: 2026-12-14

## Context

Burak reported four things while using the app:

1. First signed out from the Account page of settings. Second then signed
   in on the same screen and found the settings dialog still open on
   Account. The settings dialog is a module-level store (and so are other
   in-memory panels), and a sign-out only navigated to `/login`, so the
   state outlived the account.
2. The GIF picker looked unbalanced. Its "GIFs / Stickers" tabs used the
   voice column's tab layout, a narrow first tab and a wide second one
   (ADR 0078). With no favorites, one line of text sat at the top above an
   empty block.
3. Members and roles had no way to find a member.
4. In a community made by an English-speaking owner, its starting names
   ("Text channels", "general", …) showed in English to every reader. The
   server writes them once, in the owner's language (ADR 0084). Burak also
   saw a category "Oyun", which an owner had typed by hand; no option
   translates typed names.

Burak chose the recommended option for each.

## Decision

1. **Signing out loads the app afresh** at `/login`, through
   `accounts/startOver.ts` (`window.location.replace`). No dialog, panel or
   store from the last account survives, including state added later. A
   per-store reset was rejected because each new store would need a reset
   that someone could forget.
2. **The GIF picker's tabs are equal halves** (`.column-tabs.even`). An
   empty favorites list, or a community without stickers, shows the
   framed empty state (ADR 0095) filling the space the grid will take.
3. **A member search sits at the end of the "Members (n)" heading.** It
   matches the display name or the username, ignoring case and accents
   (the quick switcher's `fold`). With no match, the table gives way to
   the framed empty state: "No member matches “…”." The count stays the
   community's total.
4. **Starting names read in the reader's language.**
   `communities/channelName.ts` keeps the four starting names in the four
   languages, the same words as the server's gettext. `shownName` turns any
   of them into the reader's version. Two entry points apply it to what
   they load: the community (its categories and channels) and the quick
   switcher's places. `channelPlace` applies it too, which covers the
   inbox, saved items, search, forwards and notifications. Catch up and
   the upcoming events apply it where they name a channel. Any other name
   shows as it was typed.

## Consequences

- A sign-out costs one page load. On the desktop app the webview reloads
  the same way.
- Matching is by name, not by a stored flag, so an owner who types exactly
  "general" also has it shown as "genel" to a Turkish reader. That is the
  intended reading of a generic word, and no migration was needed. The
  match is exact, so "GENERAL" or "General chat" stays as typed.
- The table of starting names must change with the server's gettext. A
  test pins the Turkish names.
- Names already loaded do not change when the language changes mid-session.
  They change at the next load of the community.
