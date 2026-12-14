# ADR 0100: No loading flash between sections

- Status: accepted
- Date: 2026-12-15

## Context

Burak saw a loading shape flash for a moment when moving to Bans in the
community settings. ADR 0080 had removed the same flash from channels,
Catch up and the community, but many sections still loaded their list into
plain component state on every mount. Even when the answer came quickly,
every visit showed a skeleton first.

A scan of the client found thirteen of them:

| Where | What |
|---|---|
| Community settings | Bans, Moderation log, Members, Invites, Reports, Ownership |
| Account settings | Two-step sign-in, Devices |
| Friends and group start | The friends list, the friends to pick from |
| Home | Upcoming events |
| Side panels | Saved messages, Inbox |

Stickers, custom emoji and community sounds were already fine: they live in
stores that keep each community's list across mounts.

## Decision

1. **`useKeptState(key)`** (`data/useKeptState.ts`) is a `useState` that
   remembers:
   - It starts from the value last kept under `key` in the memory cache of
     ADR 0080, and keeps every new value there.
   - The existing loaders stay as they were. The fresh answer simply
     replaces what is shown.
   - The key carries what the list depends on, such as `bans:<community>`
     or `inbox:<user>:<filter>:<unread>`. A late answer for an old key is
     kept under that key and does not show.
   - All thirteen sections use it. As before, nothing is written to disk,
     and signing out forgets everything.
2. **A skeleton waits a quarter second.** `.skeleton-items` fades in after
   250 ms, so a first load that is quicker shows nothing rather than a
   flash of grey.

## Consequences

- Coming back to a section shows its last list at once. A change made
  elsewhere in the meantime appears when the fresh copy arrives, usually
  within a moment.
- A slow first load still shows the skeleton, only a quarter second later.
- The e2e memory cache scenario now also goes Bans, Moderation log, Bans
  and fails if a skeleton enters the page.
- Left as they were: the deletion preview on the account page and the
  friend picker in group settings. Both are rare, one-off screens.
