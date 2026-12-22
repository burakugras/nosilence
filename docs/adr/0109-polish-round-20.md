# ADR 0109: Twentieth polish round: group chats

- Status: accepted
- Date: 2026-12-22

## Context

This round covered direct messages and group chats in both themes: making a
new group, the group's own page and its details panel, seen by the group's
creator and by a member. Four things stood out:

1. The open group panel was a column of plain text rows: names without
   pictures, and Remove, Rename, Add and Leave group all looked like links
   set at different places on the line.
2. On the New group page, Create group stayed greyed out until two friends
   were chosen, and nothing said why.
3. The group header repeated every member's name after the title, the
   viewer's own included, and long lists were cut off. The panel just below
   names them again.
4. A direct message or a group has no voice or video call at all: calls live
   only in community voice channels. This is a feature of its own and gets
   its own decision.

## Decision

1. **The group panel is a card**: the same raised background and border as
   other cards, at most 560px wide. Each member is a row with their picture,
   display name and @username; the creator keeps the creator badge. Remove,
   Rename, Add and Leave group are secondary buttons. Remove and Leave group
   use a new `.calm-danger` style: they turn red only on hover or keyboard
   focus, so a list of people is not a column of red words. Each Remove
   button names who it removes ("Remove Ayşe") for screen readers.
2. **Create group can always be pressed.** With fewer than two friends
   chosen it says "Choose at least two friends." under the friends, as a
   field error (ADR 0104): the list of friends is a labelled group described
   by the message, and focus moves to the first friend not yet chosen.
   Choosing a friend clears the message.
3. **The header says how many people are in the group** ("3 people") in
   place of the names, in all four languages with their plural forms.
4. **Calls in direct messages and groups are left to their own ADR**, after
   the design questions (who can start one, how others are told, and how it
   fits with community voice) are answered.

## Consequences

- The group panel reads as a list of people with tools under it, and the
  red is kept for the moment someone points at a removal.
- Tests: unit tests for the group header count, the member rows and their
  button styles, and the too-few message on the New group page. The
  `14-groups` e2e scenario checks the count, the pictures and the named
  Remove button. The tour checked the panel, the hover colours and the
  message in both themes, for the creator and for a member.
