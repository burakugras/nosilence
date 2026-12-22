# ADR 0108: Nineteenth polish round: personal settings

- Status: accepted
- Date: 2026-12-22

## Context

This round covered the personal settings in both themes: Voice and video,
Notifications, Appearance, Language and Keyboard shortcuts, and the Inbox
and Saved panels on the page header, both empty and with content. Three
things stood out:

1. In Settings → Keyboard shortcuts, the list had a scroll box of its own
   inside the section, which scrolls too. The list was cut off at the
   section's bottom, and two scroll bars worked one inside the other. The
   box was made for the small shortcuts dialog (Ctrl+/), where the list is
   all there is.
2. "Test microphone" and "Preview camera" looked like links. The microphone
   one sat alone next to an empty level bar, and neither looked like
   something to press.
3. The empty Saved panel said "Save a message to find it here again." but
   not how to save one.

## Decision

1. **`ShortcutsList` takes `scrolls`**, true by default. In its own dialog the
   list keeps its height limit and is a Tab stop, so the arrow keys and Page
   Down read the rest. In Settings it is `scrolls={false}`: no height limit,
   no Tab stop, and the section scrolls as one.
2. **The test and preview buttons use the secondary button look**, as the
   other buttons in Settings do: Test microphone / Stop test and Preview
   camera / Stop preview.
3. **The empty Saved panel says how**: "Point at a message and choose the
   bookmark, Save message: it waits here. Only you see these." It names the
   button's own label, in all four languages.

## Consequences

- The shortcuts in Settings are read with the section's scroll bar, and Tab
  moves from the section list straight to what follows.
- Tests: unit tests for the two kinds of shortcuts list. The tour checked
  that Settings → Keyboard shortcuts has a single scroll box in both themes
  and that the Ctrl+/ dialog still scrolls. The `27-camera` e2e scenario
  presses Preview camera by its name, which did not change.
