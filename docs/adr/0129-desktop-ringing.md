# ADR 0129: A call that rings on the desktop

- Status: accepted
- Date: 2026-12-24
- Amends: [ADR 0110](0110-conversation-calls.md) (calls in conversations)

## Context

A conversation call rings with a card, a sound and a system notification
(ADR 0110). The desktop app's window itself did nothing, and two cases were
easy to miss. A window behind other programs had no mark on the taskbar,
and a window closed to the tray had no button at all. The ring sound also
repeated with a timer. Once a page has been out of sight for five minutes,
Chromium slows a page's repeating timers to once a minute, so a ring in the
tray could stop after a few repeats. Burak chose a window that flashes
without taking the focus.

## Decision

**The window flashes and keeps out of the way.** While a call rings, the
desktop app calls `call_ringing` with "Ayşe is calling" (or the group's
wording), and with nothing once the ring is over.
- A window that is not focused gets its taskbar button flashing until it is
  used (Windows' critical attention request).
- A window in the tray first comes back minimised, without being activated
  (`SW_SHOWMINNOACTIVE`), so there is a button to flash and nothing the
  user does is interrupted.
- The tray's tooltip says who calls.
- When the ring ends, the flashing stops and the tooltip goes back. A window
  that came out of the tray only for the ring, and is still minimised, goes
  back to the tray.

Nothing comes to the front by itself, so a game or a sentence being typed
keeps its keys.

**The sound without timers.** The ring's repeats (every 3 s, 12 of them,
past the server's 30 s ring) are laid out on the audio clock at once. The
browser does not slow the audio clock for a page out of sight. When the
ring ends, the rest is faded out. Deafening while it rings stops the sound;
the card stays. Do not disturb keeps it quiet as before.

## Consequences

- No new plugin or permission: the flashing and the tooltip are Tauri's,
  and the quiet showing is one Windows call.
- In a full-screen game the taskbar is hidden. The sound and the system
  notification still reach the user there.
- Do not disturb chosen while a call already rings takes effect from the
  next ring.
- Tests: the ring is laid out once and stopped at its end; deafening stops
  it. The desktop part is checked by clippy; its look needs the desktop
  app itself.
