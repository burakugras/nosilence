# 0187: The start fetches only what it shows

Date: 2026-12-29

## Context

The app came as one file of 898 kB and one of 221 kB, whatever page was opened.
At the start 141 of the 877 kB in the larger one ran. Everything also came in a row: first the
code, then the words of the language (for everyone but English readers, who
always had English built in, as did the others on top of their own), then the
question who is signed in.

## Decision

**What is not shown comes later** (`parts.ts`, `ui/later.tsx`): channels and
conversations, Friends, the settings of the user and of a community, and what
opens beside or over the page. A part is fetched when it is first shown, or
before that in a quiet moment about three seconds after the start, one after
another. One that does not come is asked for three times; then the guard around
it (ADR 0183) says so and offers another try. Until it is there its place is
kept, so nothing moves. The quick switcher stays in the start: what is typed right
after Ctrl+K belongs in it (ADR 0136).

**What is needed is asked for at once.** `main.tsx` is now 4 kB: it asks for the
words and for the page at the address. The rest of the start (`start.tsx`) and,
on the web, `/api/me` are named in the HTML, so the browser fetches them without
waiting for any code.

**English is a language like the others**, fetched when it is used. The types
already see to it that each has every word.

**Few files.** Shared modules would have made dozens of tiny ones. `start.ts`
(a small Vite plugin) puts what the start needs into one file and what channels
and conversations need into another.

Alternatives:

- _Split without fetching ahead._ Less traffic, but every first click waits.
- _Split by library (`vendor`)._ Helps after an update only; the first start
  fetches as much as before.
- _Draw the first page on the server._ The pages are encrypted; the server has
  nothing to draw.

## Measured

Production build, gzip, Chrome, median of five, in milliseconds until the content
stands there. "Slow": a processor four times slower, 10 Mbit/s, 40 ms away.
Runs differ by up to about 80 ms.

| Start                      | Before | After |
| -------------------------- | -----: | ----: |
| Home, first visit, slow    |   1050 |   860 |
| Home, seen before, slow    |    700 |   610 |
| Home, first visit, fast    |    215 |   180 |
| Home, seen before, fast    |    130 |   125 |
| Channel, first visit, slow |   1090 |   965 |
| Channel, seen before, slow |    620 |   620 |

Fetched before Home stands there: 476 kB, now 378 kB.

## Consequences

- After a new version is put online, a page still open from before may not find
  a part it has not fetched yet. The guard says so; reloading helps. Fetching
  ahead makes it rare.
- A test that opens a later part waits for it, or loads them all first
  (`beforeAll(fetchTheRest)`).
- React DOM (198 kB) is now the largest thing in the start, and the questions the
  app asks the server after signing in take most of the remaining time.
- The desktop app reads its files from the disk; it gains the smaller amount of
  code to read, not the shorter way. That was not measured.
