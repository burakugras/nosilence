# ADR 0086: Keyboard paths through messages and areas

- Status: accepted
- Date: 2026-12-14

## Context

Every message's tools are hidden until the row is hovered or has focus
(ADR 0073). A grouped row with nothing focusable in it could not show them
by keyboard, and reaching the message list meant tabbing through the whole
sidebar. The ROADMAP kept this as "Keyboard path through messages".

Options:

- **Messages and areas**: one tab stop in the message list with arrow keys
  between messages and letter keys for the common tools, F6 between the
  app's areas, and a "Skip to content" link;
- **Messages only**: the list alone, no way to jump between areas;
- **Everything at once**: also arrow keys in the channel and member lists
  and a per-list shortcut sheet; much larger, and those lists already work
  with Tab.

Burak chose the first.

## Decision

- **One tab stop in the list (roving tabindex).** Each message row has
  `tabIndex=-1`; the one the reader picked last has `0`, otherwise the
  newest. The choice is kept in the list's `data-stop`, so new messages do
  not move it. It is done on the DOM (`communities/messageKeys.ts`), not in
  React state, so moving through messages renders nothing.
- **Keys on a message:** ↑/↓ and Home/End move; R replies; E edits one's own
  message (not polls or stickers, and only while edits are left); Enter
  goes to the message's tools, where ←/→ move between them and Escape comes
  back to the row; Escape or Tab go to the message box. Typing on a message
  writes in the box, as it does with nothing focused. The keys are read out
  through a hidden description on the list and listed in the shortcut sheet.
- **Areas:** elements marked `data-region` (communities, the side list,
  messages, the message box, members, the main view). F6 and Shift+F6 step
  through the visible ones, skipping anything under an open dialog; landing
  on an area focuses its current item, else its first focusable one.
- **Skip link:** the first thing Tab reaches, shown only on focus; it lands
  in the main view's first area (the messages in a channel).
- The shortcut list scrolls now, so it takes focus (a named region).
- Found by the accessibility check on the way: the Home and community
  buttons and Catch up's "Mark read" carried an `aria-label` that did not
  contain their visible count or text (WCAG 2.5.3, label in name). Their
  name is now hidden text inside the element, with the visible parts hidden
  from screen readers; what is read out is unchanged.
- The focused message wears the hover tint with a 2px accent outline, and
  its time and tools show as on hover.

## Consequences

- Screen reader and keyboard users reach and act on a message without the
  mouse; the ROADMAP's deferred row is done.
- New areas need only a `data-region` attribute.
- Arrow keys in the channel and member lists stay deferred; Tab still
  covers them.
- Tests: `messageKeys.test.tsx` (tab stop, keys, reply/edit rules,
  composer), `shortcuts/regions.test.ts` (area order, F6, skip link), and
  e2e scenario `62-keyboard` (skip link, F6, arrows, tools, reply).
