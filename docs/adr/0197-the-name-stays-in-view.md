# 0197: The name stays in view, and lists are lists

Date: 2026-12-31

## Context

A polish round: every page, menu, dialog and settings page was filled with
ordinary content and looked at in the light and the dark theme. It found:

- **A thread open beside a channel cut the channel's name** to "gen…": seven tools
  took the room of the header.
- **Each line of a code block had a frame of its own** inside the block's, since
  inline code got a border (ADR 0087).
- **Lines that start with "- " or a number stayed plain text**, and a long one went on
  under its dash.
- **On Home and Friends the bookmark stood beside the title**, away from the other
  tools; in a channel it is beside the search.
- **The ready times said things twice**: "Tomorrow, tomorrow 09:00".
- **Forwarding listed people by name alone**: two of the same name looked the same.
  Until the list had loaded it was an empty box.

## Decision

- **In a header narrower than 480 px the tools used less go behind "More"**: threads,
  pinned messages, media and saved messages. The search, the inbox and the members
  stay. The same buttons are kept, only hidden, so a panel opened from one stands
  at "More", which also gets the focus back. A dot says that a thread has news.
- **Two or more lines in a row with "- ", or numbered in order, are a list.** One line
  alone stays as written ("- ok"), and so do numbers that are not in order: a list
  would show other numbers than were typed. Lists are drawn as elements like the
  rest (ADR 0035), and previews keep the dashes.
- **A ready time says only what its name leaves out**: "Tomorrow" 09:00, "Next week"
  Mon 09:00. Past midnight, "In 3 hours" still says tomorrow.
- **Forwarding shows pictures**: a person's, a community's mark; and grey rows while
  it loads.

## Consequences

- Older messages with such lines are drawn as lists too: what is stored is only
  the text.
- A dialogue written with a dash on each line is drawn as a list.
- In a conversation, the bookmark now stands before the call button.
