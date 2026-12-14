# ADR 0092: Seventh polish round: busy conversations

- Status: accepted
- Date: 2026-12-14

## Context

The earlier rounds looked at empty places, settings and long languages. This
one filled a channel (replies, reactions, an edit, a deletion, code, a pin, a
thread) and opened what sits around it: the person card, the emoji and GIF
pickers, pins, the inbox, Saved, search results and a direct conversation,
in both themes (26 shots). Most held up. Three things did not:

1. a reaction the user had not given was hard to see: its pill had the
   list's own colour and a faint edge, so it read as loose text, not a
   button;
2. with a thread open, opening the inbox, Saved or search results put a
   second panel beside it, and at 1280 pixels the channel shrank to about
   230 pixels: its name cut to "gener", hidden behind the search field, and
   messages broke every few words;
3. while editing a message, its hover bar of tools sat over the edit box's
   corner.

For the second, the options were one panel on the right at a time, a
minimum width for the channel with narrower panels, or the inbox and Saved
as popovers over the page. Burak chose the first, and all three fixes.

## Decision

1. A reaction pill has the hover tint and the strong border in both themes;
   the user's own keeps its accent.
2. **One panel on the right** (`layout/rightPanel.ts`): while search results
   for this community, Saved or the inbox show, the open thread waits hidden
   (its state kept) and comes back when they close. Opening a thread, by
   hand or from a search result or a notification, closes them: the newest
   panel wins. A search result in a thread therefore closes the results.
3. A message being edited carries `editing`, and its tools stay hidden; the
   box and its "Enter to save, Escape to cancel" line are the tools then.

Not changed: the "Pinned" note in the middle of the window (ADR 0070) stays
3.5 seconds where it is; a mention typed without picking a person stays
plain text, as designed (ADR 0068).

## Consequences

- At 1280 pixels the channel is never narrower than the channel beside one
  panel.
- Search results and a thread cannot be read side by side; the search is
  run again from the box.
- Tests: `layout/rightPanel.test.tsx`; e2e `23-threads` (a search result
  opens its thread and closes the results; the inbox hides the thread and
  gives it back).
