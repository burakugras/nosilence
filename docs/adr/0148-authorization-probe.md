# ADR 0148: Every route probed for who may use it

- Status: accepted
- Date: 2026-12-26
- Builds on: [ADR 0005](0005-communities-and-permissions.md) and [ADR 0012](0012-community-management.md) (roles, the
  Policy module), [ADR 0015](0015-friends-and-conversations.md) (blocks),
  [ADR 0147](0147-test-stability.md) (tests in any order)

## Context

Each context checks who may do what, and many tests say "cannot" for one
route or another. Nothing checked that every route does: a route added
without its check, or a check that runs after the body is read and is never
reached by a test, would pass the suite. There are about 130 API routes that
name something (a community, a channel, a message, a conversation, a
person), four live topics, and a few routes that take what they act on in
the body.

## Decision

`test/nosilence_web/authorization_probe_test.exs` takes the routes from the
router itself, so a route added later is probed without anyone writing a
test for it.

- **A world, built through the API.** An owner's community with a member, a
  moderator and a third member; channels, a message and a thread reply, a
  category, an invite, an event, a webhook, emoji, a sticker, a sound, a
  report, a scheduled message, a group conversation with a message.
- **Each route's parameters filled with that world's real ids**, and a body
  that names the world's things under the names the API takes them by. The
  few routes that check a body's shape before who asks get a body that
  passes. Each request runs in a savepoint that is rolled back, so every
  route sees the same world.
- **Asked as:**
  - a stranger, signed in and in nothing of the owner's: no 2xx but the
    routes anyone may use on anyone (block, unblock, their own marks and
    settings);
  - the member, acting on another member: only what members do (read,
    write, react, vote, threads, their own settings, a call; in the group,
    pin and rename);
  - the moderator, acting on the owner and on another moderator: only the
    Policy module's list (bans and the log, reports, emoji, stickers,
    sounds, slow mode, the word filter, invites, webhooks, events, any
    message), never structure, roles, ownership or statistics;
  - the member blocked by the owner, in their direct conversation: reading
    it only.
- **Body ids and live topics.** A stranger cannot save, set a reminder on, or
  schedule into someone else's channel or conversation, nor open a
  conversation with someone they share nothing with; the member, who may,
  gets the same requests done. A stranger joins no one else's community,
  voice, call or user topic.
- **The control.** The owner, who may, gets every route done but a listed
  few, each for a stated reason (the body would need what only the apps
  make, or the target is not in that state). So a refusal above is for who
  asked, not for the request's shape. A new route is either done by the
  owner or added to that list on purpose.

Two mutations were tried to check that the probe catches what it should:
letting a moderator act on anyone (the moderator test fails at once) and
making anyone a member of any conversation (the stranger tests fail).

## Consequences

- No route let anyone do more than the Policy module and the ADRs say. Also
  checked by hand: a banned person cannot come back through an invite; a
  webhook's secret is kept hashed and compared in constant time; an
  attachment can be attached only by whoever uploaded it, once; identity
  keys are public keys, readable by id, as end-to-end encryption needs.
- A route added without its check fails the suite. A route whose rules
  differ (a new thing members may do) is added to its list with the reason.
- The probe adds about 4 seconds to the server suite.
