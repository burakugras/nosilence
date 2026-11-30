# ADR 0028: End-to-end checks before every pull request

- Status: accepted
- Date: 2026-11-30

## Context

Unit tests (`mix test`, Vitest) check pieces in isolation; several problems this
year were only visible with two real users in real browsers: a panel jumping while
switching communities, a stream that would not start, Vite serving stale modules.
They were found with one-off scripts that were thrown away after each feature, so the
same checks were never run again. Burak asked for a steady level of quality, with the
testing done by the agent. Three choices: keep one-off scripts (A), a permanent suite
in the repository run before every pull request (B), or B in CI as well (C).

## Decision

**B.** `tools/e2e`: Playwright (`playwright-core`, the same version as netlab) drives
installed Chrome with a fake microphone (spoken sentences) and fake screen capture,
against the running development stack. One file per scenario in `scenarios/`, run in
order; `npm test` runs them all, `--only` some. Each run makes fresh communities and
deletes them; two accounts are reused, since making accounts is rate limited.

What a scenario checks is what a person would notice: a message arriving live, a
decrypted voice being heard (measured on the received track), a video playing,
an element not moving on any animation frame. On failure: the reason, screenshots of
both pages, exit code 1.

Running it before every pull request is part of the workflow; the results go into the
pull request. CI (C) is deferred: it needs LiveKit, the object store and PostgreSQL in
the runner and a browser with media, for little gain while one person develops.

## Consequences

- New features come with a scenario, or a step in an existing one.
- The suite found a real race on its first runs: a community list fetched before a
  rename could arrive after it and undo it (`refreshCommunities` now drops older
  loads and fetches again when a live change arrived meanwhile).
- The suite needs Windows (text-to-speech for the microphone) and Chrome installed.
