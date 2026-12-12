# ADR 0079: Disconnect only below your rank

- Status: accepted
- Date: 2026-12-13

## Context

In a voice channel's list in the channel column, every moderator saw a
Disconnect button (✕) on everyone else's line, the owner's included. The
server refuses a moderator acting on the owner or another moderator (ADR
0012), so the click failed and "not allowed" appeared at the bottom of the
channel column, far from the click and in the server's words.

The members column's menu already checked ranks with `outranks`.

## Decision

- The channel column shows the Disconnect button only on the line of someone
  the user outranks, like the members column. A moderator sees none on the
  owner's or another moderator's line; the owner sees one on everyone else's.
  While the members' roles are loading, no line has one.
- If the server still refuses (a role changed meanwhile) or the request
  fails, a toast (ADR 0070) says so in plain words: "You can't disconnect
  <name>." or "Could not disconnect <name>." Nothing is written under the
  channels.

## Consequences

- A unit test in `CommunityView.test.tsx` checks the buttons for a moderator
  and the toast on a refusal.
- e2e `58-disconnect-rank`: a moderator in a call with the owner has no
  button on the owner's line; the owner has one on the moderator's. It fails
  without the change.
