# ADR 0125: The welcome screen

- Status: accepted
- Date: 2026-12-24
- Follows: [ADR 0124](0124-community-templates.md) (part one, templates)

## Context

The second part of Burak's third idea: a new member first sees the
community's welcome and rules, then picks the channels that interest them.
There are no custom roles (owner, moderator, member only), and every
member sees every channel, so "picking" is about what reaches them.

Burak chose:

- The welcome screen shows the welcome text and rules, then a channel
  choice. Channels left out are muted for that member; no role system.
- With rules, a new member cannot write or react until they accept them,
  but can read everything. Without rules there is nothing to accept.
- Templates draft a welcome text and rules.

## Decision

**Stored in plain.** `communities.welcome` (up to 1000 characters, line
breaks kept) and `communities.rules` (up to 15, each up to 300; blank ones
left out). They are plain like the community's name: a new member reads
them before their app holds the community's key (ADR 0030), and they are
not conversation. The owner sets them (`PUT /api/communities/:id/welcome`,
the same permission as renaming); members' apps load the community again
(`community_updated`).

**Who must accept.** `memberships.onboarded_at`: when the member went
through the welcome screen. Members from before this change, and the
owner who makes a community, count as through. When a community gets its
first rules, everyone already in counts as through too: the rules hold for
those who join after them. Changed rules ask nobody again.

**The gate.** `Communities.authorize/3` refuses `:send_message` (sending,
reacting, voting) with `{:error, :rules_not_accepted}` (403, with
`rules_not_accepted: true`) while the member has not gone through and the
community has rules. Reading, voice and everything else are open.

**Through.** `POST /api/communities/:id/onboarding` with `muted`, the
channel ids to skip: each is set to "no notifications" for the member
(ADR 0018's channel level; ids of other communities are ignored), and
`onboarded_at` is set. The community's payload says `onboarded`.

**In the app.**

- Opening a community not yet gone through, with a welcome or rules, shows
  the welcome dialog: the text, the numbered rules and "I have read the
  rules" (or "Continue" without rules), then "What would you like to
  follow?" with every channel ticked. Done saves.
- Closing it leaves it closed for the session. While rules wait, the
  composer is replaced by "Accept the rules of this community to write
  here." with a "Read the rules" link that opens it again.
- Community settings → Overview (owner): "Welcome screen", a welcome text
  and a list of rules to add to, edit and remove.

**Templates.** Gaming, study and friends draft a welcome and two or three
rules in the owner's language; blank has none, so nothing is shown.

## Consequences

- New members land with the rules in front of them, and with only the
  channels they want making noise.
- An owner who never writes rules changes nothing for anyone.
- Rules are visible to the server, like the community's name.
- Not done: custom roles picked on the welcome screen, asking members again
  when rules change, and moderators editing the welcome. Each waits until
  it is needed.
