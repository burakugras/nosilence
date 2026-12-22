# ADR 0105: Sixteenth polish round: moderation

- Status: accepted
- Date: 2026-12-22

## Context

This round covered moderation in both themes, from both sides: a member
reporting a message and a member, the Reports box, timing out and banning
from the member card, what the timed-out and the banned member see, and the
settings sections for auto moderation, bans, the moderation log, and members
and roles.

Most of it held up. The report dialogs, the Reports box and the ban and
timeout popovers read well. Three things did not:

1. A member removed or banned while the community was open saw
   "Community not found. It does not exist, or you are not a member any
   more." The community also stayed in their list until its next load.
2. Times near now were written in full: "Timed out until 22 Dec 2026,
   11:39" for a timeout ending ten minutes later. This showed in the
   timeout note, the member card, the members list (on two lines) and the
   moderation log. The chat says "Today 11:29".
3. Sending a report without a category said "Choose what is wrong." above
   the buttons, and the focus stayed where it was. Forms now put the
   problem under its field (ADR 0104).

Burak chose all three.

## Decision

1. **Removed while it is open.**
   - When the community's channel says the user was removed (a ban, a
     removal, or the community deleted), the page title becomes "You are no
     longer in {name}". The text below says they were removed or it was
     deleted, with the link home.
   - The community leaves the list at once (`dropCommunity`), and its kept
     copy is forgotten (`forgetKeptKey`, ADR 0080).
   - A list load that started before the removal is fetched again, as for
     renames, so it cannot bring the community back.
   - Opening a community the user is not in keeps the old "Community not
     found".
   - Ban and removal are not told apart: the server sends one `removed`
     event for both.
2. **Times near now.**
   - `whenAhead` writes a coming time as "today 11:39", "tomorrow 09:00",
     or the full date. Timeouts use it in the note, the card, the members
     list and the log.
   - Past times in the log, the bans list and the Reports box use `when`
     ("Today 11:29", "Yesterday 20:14"), as the chat does.
   - Turkish sentences say "bitiş: {value}", because "tarihine kadar"
     does not fit "bugün 11:39".
3. **A report without a category.** The message shows under the choices
   (`aria-invalid`, `aria-describedby` on the radio group). The first
   choice takes the focus. Choosing one clears the message.

## Consequences

- A banned member is told plainly what happened, without waiting for a
  reload.
- New and changed tests:
  - unit: `communityList.test.ts` (drop, and no older list undoing it);
  - unit: `CommunityView.test.tsx` (the page after a removal);
  - unit: `when.test.ts` (today, tomorrow, yesterday);
  - unit: `reports.test.tsx` (the message and the focus);
  - end to end: `17-moderation` checks the banned member's page and list,
    and "timed out until today HH:MM".
