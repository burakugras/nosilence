# Nosilence roadmap

Sizes: **S** small, **M** medium, **L** large. No dates: a phase is done when its
"done" criteria are met and its tests pass, not before. The next phase starts only then.

## Working rules

1. **Boundaries.** The backend is split into contexts (Accounts, Communities, Voice,
   Messaging). Contexts call each other only through their public functions.
2. **Definition of done** for every phase, measurable and covered by tests.
3. **Tests from day one.** CI runs on every push; a red build cannot be merged.
4. **Decision records.** Every significant technical decision gets a short ADR in `docs/adr/`.
5. **Small changes.** One feature per branch and pull request, reviewed before merge.
6. **Limits are configuration.** Room capacity, minimum age and retention periods are never hard-coded.
7. **Clean-up at the end of each phase.** Short refactoring pass before moving on.
8. **Nothing deferred is forgotten.** Anything we postpone goes into [Deferred](#deferred)
   with a target. At the start of each phase we review the list and raise what is due.

## Phases

### Phase 0: Foundation (S)
Phoenix skeleton (`server/`), React + Vite + TypeScript (`client/`), GitHub Actions for
tests and formatting, SPDX license headers, ADR folder, THIRD-PARTY-NOTICES.
**Done:** CI is green; `mix test` and `npm test` run.

### Phase 1: Walking skeleton (M)
Thinnest end-to-end slice: the backend issues a LiveKit token, a React page joins a room,
two browser tabs hear each other, mute and unmute work. No accounts yet.
**Done:** two tabs talk; latency is measured for the first time.

### Phase 1.5: E2EE spike (S)
Throwaway experiment: can openmls, compiled to WebAssembly, run in the browser and feed
keys to LiveKit's end-to-end encryption? Outcome recorded in an ADR.
**Done:** a clear yes or no; on "no", the plan changes before more is built.

### Phase 2: Accounts (M)
Email and password sign-up (Argon2), email verification, password reset, Google sign-in,
18+ age confirmation. Cookie sessions on the web, tokens on desktop.
**Done:** sign-up, sign-in, sign-out and reset flows pass their tests.

### Phase 3: Communities and permissions (M)
Create a server, invite links, voice channels, membership and roles (owner, member).
The room capacity limit (default 8) is enforced before a token is issued.
**Done:** tests prove non-members and the ninth participant are rejected.

### Phase 4: Presence and text channels (M)
Phoenix Channels gateway as its own context: who is in a voice channel, who is speaking.
Text messages stored in a schema ready for later E2EE (ciphertext field, device id).
**Done:** two users see each other and messages in real time; clients reconnect.

### Phase 5: Voice E2EE (L)
Keys created on devices with MLS and handed to LiveKit E2EE; keys rotate when a member
leaves; the UI shows when a call is end-to-end encrypted. Later: call identity keys,
signed calls and verifying people, with a shield and a warning when a key changes
(ADR 0050).
**Done:** tests show the server only sees encrypted media and keys rotate on leave.

### Phase 6: Desktop (M)
Tauri shell and platform layer, system tray, Windows installer. Global push-to-talk was
moved to the deferred list (the method is not decided yet).
**Done:** the installed Windows app talks in the same room as a web user.

### Phase 7: Robustness and compliance (M)
In two parts. **7a, security and data:** rate limits, the legally required traffic log,
automatic retention jobs (30 days / 1 year), account deletion and data export, a Rust
dependency audit. **7b, networks and measurement:** reconnect and packet-loss tests under
emulated bad networks, p95 latency measurement, anonymous aggregate metrics, LiveKit
webhooks for voice presence.
**Done:** all four performance targets are measured and met:
mouth-to-ear p95 < 150 ms, join < 2 s, reconnect < 3 s, intelligible speech at 10% packet loss.

Burak decided on 2026-11-23 that renting servers and the legal review come last: they
mean releasing the app. Development phases 8 to 11 come first.

### Phase 8: Community management (M)
Transferring ownership (also when deleting an account), a moderator role, renaming,
deleting and ordering channels, editing messages.
**Done:** a community can be run without its owner doing everything, and handed over.

### Phase 9: Voice quality and control (M)
Loss protection that works with E2EE, the two-speed full reconnect, push-to-talk,
choosing microphone and speaker, input level.
**Done:** speech stays clear at 10% loss without guessing most lost audio; the chosen
devices and push-to-talk work on web and desktop.

### Phase 10: Desktop maturity (M)
First Google sign-up inside the app, automatic updates from GitHub Releases (signed),
desktop notifications.
**Done:** a new version reaches an installed app without reinstalling by hand.

### Phase 11: Social features (L)
Split in two (Burak, 2026-11-26):
- **11a:** usernames, friends, blocking, direct and group messages (ADR 0015).
- **11b:** profile picture and status, mentions and reactions, and the notification
  work deferred from phase 10. Split again (Burak, 2026-11-26): **11b-1** profile
  picture, status, mentions and reactions (ADR 0017); **11b-2** the notification work,
  friends' status, who reacted and mentions on the rail (ADR 0018).
- Between them (Burak, 2026-11-26): a new layout with design tokens and dark and light
  themes (ADR 0016), so 11b's screens are built once.
**Done:** people can find each other and talk outside communities.

### Phase 11c: End-to-end encrypted text (L)
Burak, 2026-12-01: "like Discord", so no device approvals and history on every device;
the password opens the keys (ADR 0029). In five parts, each its own pull request:
- **E1:** account keys and the vault, login keys in place of passwords (ADR 0029).
- **E2:** encrypted community channels: community keys for members, new members get the
  earlier keys, a removal changes the key; search through a blind index (ADR 0030).
- **E3:** encrypted direct and group conversations; a member added to a group reads the
  history (ADR 0031).
- **E4:** conversations' search through the blind index; drop the server's plain text
  and search columns. Done within E3 (ADR 0031).
- **E5:** replaced (Burak, 2026-12-02): a forgotten password must lose nothing, so the
  server keeps an escrow of keys (ADR 0032); text is encrypted but not end to end.
  Verifying people is deferred. Burak, 2026-12-09: text stays this way, no end to end
  encryption later either.
**Done:** messages and files are encrypted on the device; the server holds an escrow of
the keys (ADR 0032).

### Phase 12: Release (M)
Server hosting, HTTPS, TURN, backups, legal texts with legal review, in-app
"Source code" link (AGPL), security review, code signing, production addresses.
**Done:** a closed test with real users has taken place.

## After the MVP
Video (camera), richer roles, mobile apps.

## Deferred

Postponed on purpose. Reviewed at the start of every phase.

| Item | Decided in | Target |
| --- | --- | --- |
| Signing each message with the person's identity key, so that not even someone with the place's key can write under another name (ADR 0202 checks the author without a signature) | Round 13 | After the MVP |
| Verifying people with a QR code (needs camera scanning and a QR library; the emoji comparison is done, ADR 0050) | Phase 5 | After the MVP |
| Hiding who speaks when from the media server (audio level header, packet timing) | Phase 5 | After the MVP |
| Code signing for the Windows installer (SmartScreen warning until then) | Phase 6 | Phase 12 |
| Production server address in `client/.env.desktop` and the desktop CSP | Phase 6 | Phase 12 |
| macOS app: check WebKit (WKWebView) with microphone and E2EE first | Phase 6 | After the MVP |
| Linux app: first update zbus to 6.9.0 or later and remove RUSTSEC-2026-0724 from the cargo audit exceptions | Rust audit (2026-12-27) | Before any Linux build |
| Disk encryption for the database and backups | Phase 4 | Phase 12 |
| Legal review of retention periods (traffic logs 1 year, metadata 30 days, moderation log 90 days) | Phase 0 | Phase 12 |
| Hosting choice (VPS) | Phase 0 | Phase 12 |
| Contributor licence agreement before accepting outside contributions | Phase 0 | First outside contribution |
| Whether to move to `AGPL-3.0-or-later` | Phase 0 | When a new AGPL version is published |
| Behind a reverse proxy, rate limits and traffic records need the real client address (trusted `X-Forwarded-For`) | Phase 7a | Phase 12 |
| Restricted access to traffic records, with every access logged; a way to answer lawful requests | Phase 7a | Phase 12 |
| Re-check ignored Rust advisories (`.cargo/audit.toml`) when openmls or Tauri are updated | Phase 7a | Every dependency update |
| Run tools/netlab on a schedule (nightly) on a dedicated machine | Phase 7b | After the MVP |
| Production webhook URL in the LiveKit configuration | Phase 7b | Phase 12 |
| Offer the LiveKit fixes upstream (audio loss proxying in the server: a pull request with a test; the 2 s wait in livekit-client: an issue first, as their rules ask), after reading and signing LiveKit's contributor licence agreement; then drop `infra/livekit/` and `client/patches/` once LiveKit releases them | Phase 9 | Phase 12, right before the release (Burak, 2026-11-26); until then we run our own image and patch |
| Global push-to-talk through a keyboard hook (keys pass through, more buttons) once the installer is signed | Phase 9 | After Phase 12 |
| Global mute and deafen shortcuts in the desktop app, working in the background (a global shortcut plugin, like push-to-talk above; ADR 0054) | Phase 11 | After Phase 12 |
| Emoji newer than Unicode 12.0 (Windows 10 cannot draw them); community emoji and skin tones are done (ADR 0038) | Phase 11b-1 | After the MVP |
| Clicking a desktop notification opens the channel (the Windows notification plugin cannot report clicks yet) | Phase 11b-2 | When the plugin supports it |
| Search on the device once text is end-to-end encrypted (a local index of decrypted messages behind `search/sources.ts`; drop the server's search column, ADR 0025) | Search (2026-11-29) | Not planned (Burak, 2026-12-09): no text E2EE, so people never lose old chats; the escrow stays and search stays on the server |
| End-to-end encrypted text again: stop the key escrow (ADR 0032) and bring back the user's side of a forgotten password; verifying people (safety codes, a warning when someone's keys change) | Phase 11c (2026-12-02) | Not planned (Burak, 2026-12-09): no text E2EE, so people never lose old chats; the escrow stays and search stays on the server |
| GIF search (KLIPY): its terms forbid searching through our server and storing its GIFs without written approval; Burak asks KLIPY (developers@klipy.com). If approved, a search tab in the GIF picker, GIFs sent as encrypted files (ADR 0042) | GIFs (2026-12-03) | When KLIPY answers |
| Attachments in production: an S3 service, its endpoint and keys (`STORAGE_*`), CORS for the apps' origins, and the desktop CSP (ADR 0027) | Attachments (2026-11-30) | Phase 12 |
| German and Russian checked by a native speaker: Claude wrote them; Turkish is checked by Burak (ADR 0084) | Languages (2026-12-13) | Before Phase 12 |
| The game being played on macOS and Linux: Steam keeps the running game elsewhere there, and the open windows need other system calls; Windows only for now (ADR 0117) | Playing now (2026-12-23) | After the MVP |
| The end-to-end suite in CI: it needs Postgres, LiveKit and storage in the runner, and two browsers; run on this machine before each merge until then (ADR 0147) | Test stability (2026-12-26) | Before Phase 12 |
| Production addresses for the attack-surface settings: `TRUSTED_PROXIES` and `CLIENT_PORT_HEADER` for the reverse proxy, `VITE_CSP_CONNECT` for the web client's LiveKit and storage, and `frame-ancestors 'none'` as a header where the web client is served (ADR 0149) | Attack surface (2026-12-26) | Phase 12 |
| On a phone: the system's Back closes an open sheet, panel or dialog before it leaves the page; the rest of the try on a real iPhone (`tools/phone`): signing in worked and the keyboard was fixed for it, but the fix itself, holding a message, sending a photo and a call were not tried there yet | ADR 0164 | When Burak returns to mobile (paused 2026-12-28) |
| Drawings over the game itself for the one who shares: a see-through window of the desktop app over the shared screen or window; today they show in the sharer's own view of the stream | ADR 0182 | If asked for |
| Freezing a shared picture to draw on it longer, and sending it to the chat | ADR 0182 | If asked for |
| `field-offset` 0.3.8 in the desktop lockfile (0.3.6 is yanked; Linux only) | ADR 0189 | After 2027-01-10 (two weeks old) |
| `zbus` 5.19.2 / 6.10.0 and `zvariant` 5.15.2 in the desktop lockfile, then take their advisories off `.cargo/audit.toml` (Linux only) | ADR 0189 | After 2027-01-13 (two weeks old), and before any Linux build |
