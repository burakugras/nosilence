# ADR 0117: The game being played

- Status: accepted
- Date: 2026-12-23

## Context

Burak chose a gamer identity as the next feature: "Playing now" under a
person's name, then "Looking for a group" posts. The two come as separate
pull requests (Burak, 2026-12-23); this record is the first. The second, the
posts, will be a message kind like a poll.

Telling which program is a game needs a list. Discord's is theirs. Lists
kept by hand go stale, and an openly licensed one (CC0) is hard to find.

## Decision

**Finding the game: Steam, plus the user's own games (Burak's choice).**

- The desktop app (`desktop/src/games.rs`) reads the game Steam is running
  from the registry (`HKCU\Software\Valve\Steam\RunningAppID`). It reads that
  game's name from the manifest in Steam's library folders
  (`steamapps/appmanifest_<id>.acf`), so no list of ours is needed.
- For other games, the user picks from the programs that have a visible
  window open now (`window_programs`: file name and title) and may rename
  each one. The list is kept on the device (`localStorage`).
- The client (`games/games.ts`) looks every 30 s, on the desktop app only.
  Steam's game comes first, then the user's games matched by file name.
- No new dependency: the existing `windows-sys` gains the `Win32_Foundation`,
  `Win32_System_Registry`, `Win32_System_Threading` and
  `Win32_UI_WindowsAndMessaging` features.

**Privacy: off until the user says yes, asked once (Burak's choice).**

- The first game found shows one card over the user panel: "Playing
  Stardew Valley?", with Show it, Don't show, and a link to Settings.
- Nothing is sent before the answer, and with "no" the app stops looking.
- The answer is kept on this device and can be changed in Settings → Games.
  That section is on the desktop app only, beside the user's games.
- Only the game's name is sent, never the list of programs.

**Showing it.**

- The desktop app sends `playing` with the name, or null, on the user's own
  topic. The server keeps it in that connection's presence entries
  (`game: %{name, since}`), so friends and fellow members see it while the
  app is open. Nothing is stored.
- The server trims the name and drops control characters. An empty name is
  none, and a name over 100 characters is refused. Sending the same name
  again keeps its start time.
- Where it shows:
  - Under the name in the members column and on the Friends page, in place
    of the status text: "Playing **Stardew Valley**", with a gamepad icon.
  - On the person's card, with how long: "· 1 h 5 min".
  - In the user's own panel: the name only, since room is short there.
- If someone has several connections, the one that plays wins.
- Development builds expose `window.__nosilenceGames.found(name)` (like
  `__nosilenceRoom`), so the browser tests can stand in for the desktop app
  and check the whole path from the question to the friend's view.

## Consequences

- Windows only for now. Other systems report nothing (`#[cfg(not(windows))]`).
- A game outside Steam shows only once the user has added it.
- Invisible users are not tracked at all, so their game never shows.
- Tests:
  - Server: `user_channel_test.exs` (presence entry, cleaning, kept start,
    refusals).
  - Desktop: `games.rs` (Valve text format, library folders, a game in a
    second library).
  - Client: `games.test.tsx` (pick, the question, "no", the 30 s loop,
    Settings) and `profile.test.ts`.
  - E2E: the `69-playing` scenario.
