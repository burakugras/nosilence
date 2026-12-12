# ADR 0075: Settings and forms

- Status: accepted
- Date: 2026-12-12

## Context

The second polish tour (ADR 0074) found the settings and a few forms out of
step with the rest of the app:

- Voice and video chose noise suppression, screen sharing quality and how you
  talk from framed lists of radios with long labels ("Strong: also removes
  …"). The notifications menu and reports already used cards with a name and
  a line under it.
- Privacy settings were checkboxes with explanations in parentheses ("(never
  while invisible; this device)").
- A friend's row showed Message, Remove and Block side by side, with the same
  weight. Removing and blocking are rare and hard to undo.
- A new group was a list of bare checkboxes with names only.

Burak chose this package ("B") after package A.

## Decision

- **`ChoiceCards`** (`ui/`): one choice from a few, each a card with a name
  and an optional line, under a section-title legend. It reuses the
  notification cards' style: the radio is hidden and the whole card is the
  choice. Voice and video uses it for noise suppression, screen sharing and
  how you talk. A choice the device cannot run (Strong without audio
  worklets) is shown dimmed.
- **`ToggleRow`** (`ui/`): an on/off setting with its name and, under it,
  what it means. Privacy's three settings and the community's sound effects
  use it.
- **Name and line are separated by a space** in both. A screen reader then
  reads "Standard The browser's noise suppression", not the two run
  together.
- **A friend's row:**
  - shows the name, then the @username in a quieter colour, without
    parentheses;
  - keeps Message as its button;
  - puts "Remove friend" and "Block" (in red) in a "…" menu. Each still asks
    to confirm.
- **A new group:**
  - friends are cards with their picture, name and @username, and a round
    tick at the end;
  - the chosen show above as chips ("Chosen 2 of 9"), each with a button
    that takes the friend out again;
  - more than six friends adds a filter field;
  - Create group is disabled until two friends are chosen.
- Two icons are added: `more` (three dots) and `check`.

## Consequences

- Radio and checkbox names now include their line. Tests find them by the
  start of the name.
- e2e `54-settings-forms` checks a friend's menu, the group chips, the voice
  cards and the privacy rows. It removes, blocks and creates nothing, since
  other scenarios need the same friends.
