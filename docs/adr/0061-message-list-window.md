# ADR 0061: A light message list: rows drawn once, at most 300 loaded

- Status: accepted
- Date: 2026-12-11

## Context

A channel opens with its latest 50 messages; "Load older messages" adds 50
at a time, and nothing was ever let go. Two costs grew with every page:

- The composer's text lives in the channel's component, so every key typed
  drew every message row again. Measured on the development stack (30 keys,
  time beyond the typing itself): 1.0 s with 51 messages, 2.8 s with 301,
  8.4 s with 1,051, about 280 ms a key.
- The page kept every row: 33,000 elements with 1,051 messages.

Scrolling itself stayed smooth. Burak chose a window with memoised rows over
memoised rows alone (the page would still grow) and a fully virtual list
(a new dependency; rows of varying height with jumps to a message; the
browser's find and screen readers would only see the rows on screen).

## Decision

**Rows drawn once.** Each message is a `MessageRow` (`React.memo`), given
only what concerns it (its message, its marks: grouped, unseen, saved,
editing, hidden, …) and one object of actions that never changes, whose
functions call the newest ones of the channel. A row draws again only when
its own props change; typing, the typing indicator and new messages leave the
others alone. Its "Today"/"Yesterday" stays right through a `today` prop.

**At most 300 loaded** (`MAX_LOADED`, `messageHistory.ts`):

- Loading older past 300 lets the newest go; the list then shows "Load newer
  messages" and "Jump to present", as after a jump to an old message.
  Loading newer past 300 lets the oldest go.
- At the present, live messages may run 50 past the limit, then the oldest
  go, but never one on screen or below it: a reader looking further up keeps
  what they see.
- The view stays put: before a change the first message on screen (or the
  one at the far end being kept) is noted with its distance from the top,
  and the list is scrolled to keep it there before the next paint. This
  replaces the height difference used for older pages, which a removed end
  would have upset.
- Messages let go are no longer counted as unseen.

## Consequences

| Loaded                            | Elements | 30 keys, beyond typing |
| --------------------------------- | -------- | ---------------------- |
| 51 messages, before               | 1,900    | 1.0 s                  |
| 1,051 messages, before            | 33,000   | 8.4 s                  |
| 1,051 asked for, after (300 kept) | 9,700    | 0.8–1.1 s              |

- Typing costs the same however much history was read.
- A reader going far back and returning loads the pages again; each is one
  quick request.
- The browser's find (Ctrl+F) and screen readers see the 300 loaded messages,
  as before they saw what had been loaded.
- Tests: the window rules (`messageHistory.test.ts`) and the list keeping its
  place while ends are let go (`TextChannel.window.test.tsx`).
