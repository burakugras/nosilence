# ADR 0106: Seventeenth polish round: the social side

- Status: accepted
- Date: 2026-12-22

## Context

This round covered the social side in both themes: the Friends page (adding
by username, the tabs, the share card), direct and group conversations, and
the Profile and Username settings. Four things stood out:

1. The display name could not be changed anywhere. It was set at sign-up and
   no route or setting touched it again.
2. The "Your username" card on the Friends page set a long username at the
   largest size, and the browser broke it mid-word.
3. Sending a request to one's own username gave the generic "Could not send
   a friend request to this user." After a request was sent, the page stayed
   on Online, which said "No friends yet", while the request waited out of
   sight under Pending.
4. The Blocked tab, when empty, was a bare line of text; every other empty
   tab uses the empty-state look.

## Decision

1. **The display name can be changed in Settings → Profile.**
   `PUT /api/me/display_name` trims the name, checks it with the sign-up
   rules (`User.display_name_changeset/2`: not empty, at most the usual
   length, no invisible characters) and saves it. The user's connections
   are told through the existing `profile_changed` event, and every
   community they are in gets a `member_updated` event, so member lists
   show the new name without a reload. The Profile section has a "Display
   name" form: the save button is off until the name changes, a problem is
   said under the field which takes the focus (ADR 0104), and success says
   "Saved. Your friends and communities see the new name." on the same line.
   There is no weekly limit, unlike usernames, since a display name is not
   an address; the `:profile` rate limit applies.
2. **Long usernames are set smaller in the share card.** Over 15 characters
   the name is set one step smaller, over 22 two steps, so it stays on one
   line in the usual cases.
3. **Adding a friend says what happened.** The user's own username (with or
   without `@`, in any case) is refused in the client with "That is your own
   username." and nothing is sent. Other refusals stay vague, so the page
   does not tell who exists or who blocked whom. A sent request says
   "Request sent to @name. It waits under Pending." and the tabs turn to
   Pending, where it is.
4. **An empty Blocked tab uses the empty-state look**, like the other tabs.

## Consequences

- Messages already on screen keep the author name they were drawn with until
  the conversation is opened again; member lists, the user panel, the
  profile card and new messages show the new name at once.
- The share card's size steps count characters, not width, so a username
  of wide letters just under a step may still wrap.
- Tests: a server test for the route (trimming, saving, the community
  event, refusals); unit tests for the Profile form, the own-username
  refusal, the turn to Pending, the share card sizes and the Blocked empty
  state; e2e `65-display-name` (a member sees the new name live) and
  `16-friend-requests` (own username, the turn to Pending).
