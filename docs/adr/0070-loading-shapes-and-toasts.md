# ADR 0070: Loading shapes and toasts

- Status: accepted
- Date: 2026-12-12

## Context

- **Loading.** While something loaded, most places showed a plain "Loading…"
  line (22 of them), and Catch up showed nothing at all. When the content came,
  the page jumped from one line of text to a full list.
- **Quiet actions.** Some actions gave no sign they had worked: pinning and
  saving a message, forwarding it, marking all of Catch up read, copying a
  username or recovery codes. The change happened somewhere the user was not
  looking, or nowhere visible at all.

## Decision

### Loading shapes

A `Skeleton` component draws grey blocks in the shape of what is coming:

| Kind | Shape | Used for |
| --- | --- | --- |
| `messages` | a picture and two lines | channels, conversations, pins, threads, inbox, saved |
| `people` | a picture and a name | friends, members, the conversations list, bans |
| `cards` | bordered cards | Catch up |
| `lines` | text lines | settings lists and events |

- **Motion.** A slow sheen moves across the blocks, only under
  `prefers-reduced-motion: no-preference`.
- **Screen readers.** The block is a `role="status"` with `aria-busy`. It reads
  one hidden line ("Loading messages…"); the blocks themselves are
  `aria-hidden`.
- **Kept as they are:**
  - "Load more" and "Older" buttons, which already show where the content
    goes.
  - The app's first boot.
  - The emoji picker.

### Toasts

- **Behaviour.** A `toast(text, kind)` store with a `Toaster` in the app
  layout:
  - It holds at most three toasts. The same text never shows twice; a new one
    replaces the old.
  - Each goes after 3.5 s and has a Dismiss button.
- **Placement.** Bottom centre, 136 px up, so a toast is above the composer and
  clear of every header's buttons. A toast at the very bottom covered the
  composer; one at the top covered a channel's header tools.
- **Screen readers.** Two live regions without a role: polite for notes,
  assertive for errors. Empty regions are therefore not taken for the page's
  own alert or status.
- **Used for:**
  - Pinned or Unpinned.
  - Saved or Removed from saved.
  - "Forwarded" or "Forwarded to N places".
  - "Marked all read", only when every place succeeded.
  - "Username copied" and "Recovery codes copied".
- **Not used for errors in forms.** Those stay next to their field
  (`FormMessage`).

## Consequences

- Client only, with no new dependencies.
- A content area keeps roughly its size while it loads, so less jumps.
- Every new quiet action should say so with `toast()`, not with a line of its
  own.
