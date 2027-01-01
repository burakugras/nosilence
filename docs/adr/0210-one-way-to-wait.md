# 0210: One way to wait, and to say it did not come

Date: 2027-01-01

## Context

A polish round over what is seldom seen: every settings page and panel while its list is on its way and when it does not come, forms with a mistake in them, a call in use, messages with everything in them; about 130 screens in both themes.

1. **A list that did not come was told in six ways.** "Server error 500." (saved messages, the inbox, search, statistics, security); a red line under the heading, with the grey shapes still pulsing below it as if it were on its way (reports, bans); only the grey shapes, for ever (emoji, stickers, sounds); an empty table (members); a line under a form's button (invites, webhooks); "No events planned" for events nobody had heard of. Few offered another try. ADR 0185 has one way to say it, used on the large pages only.
2. **While waiting, some pages showed nothing** (members, invites, webhooks, two-step verification, devices).
3. **A community's emoji, stickers or sounds that failed to load once were not asked for again** until they changed or the app was opened again.
4. **A poll with something missing said so at its foot only.** Other forms mark the field and go to it (ADR 0104).
5. **Sliders were the browser's own**, olive grey in the dark theme (left over from ADR 0209).
6. **Adding a friend left some 15 letters' room** for a username of up to 32, beside the friend shown.
7. The way out of a page that is not there had three names for one place: "Go to Catch up", "Back home", "Back to your communities", close under the words.

## Decision

**One component, `Awaited`, stands where a list is not here yet.** The list's shape while it is on its way; once it did not come, "This could not be loaded", tried again by itself (ADR 0185) and with a button. Never both, never nothing. A list seen before stays, with a line that it could not be refreshed. In settings it has the frame of an empty list, in panels their small form.

**Not heard is not none:** the events' store says which of the two it is.

**A server's error number is not the message.** It is in the sentence for whoever asks about it: "Something went wrong on the server (500). Try again in a moment."

A search the server refuses (too many, too long) keeps its reason and is not tried again by itself.

**Emoji, stickers and sounds that did not come are asked for again** the next time something needs them.

**A poll marks the field** its message is about and gives it the focus; typing clears both.

**Sliders are drawn by the app:** a thin line, the accent up to the knob and the theme's quiet edge after it. Where the system forces its colours, its own slider is used.

**Adding a friend puts the two parts under each other** when a friend is shown beside them and the window is not wide.

**One name, "Back home".** An empty list of invites says so, like the other lists in settings.

## Checked by

E2E "one way to wait": eight settings pages and a panel with the server failing, then back; the poll's mark; the slider's colours in both themes; a long username. Unit tests for `Awaited`, `Slider`, the poll's field and the events' store.
