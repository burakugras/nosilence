# 0211: Full lists, long names and large text

Date: 2027-01-01

## Context

A polish round over what an empty test community does not show: long names, full lists of members, bans, events and log entries, the larger text sizes, a window of 1100 px, in Russian, German and Turkish. Some 120 screens, with a scan for words that are cut, lie over their neighbour or take two lines.

1. **The list of members in settings lost its names.** With larger text and Russian or German button words the column of names shrank to one letter, and "timed out until" lay over the role. ADR 0154 folds the row in a small window, but measured in pixels, whatever the size of the text.
2. **A role took the name's room in the members' column:** "Ma… [Модератор]".
3. **A group or channel with a long name pushed the search and the tools out of the page**, past the right edge, at any text size.
4. **Deleting an account with communities: the three choices lay over each other** and past their card, also at the usual size, and the page scrolled sideways.
5. **How long slow mode waits was in English in every language** ("yavaş modu 5 minutes yaptı"): the plural was made in code by adding an "s", a form the scan of ADR 0089 did not know.
6. A person's card cut a long username and the role at its edge.
7. With four buttons, deleting an event fell alone onto a row of its own.
8. In the form of an event, larger text cut the end of a time ("12:00 A").
9. Many cut names did not say the whole name when pointed at.

## Decision

**A fold that depends on room for words is measured in `em`,** the page's own text size, not in pixels: the members' rows in settings, a lobby's room cards, the choices for handing over a community.

**In the members' column a role is a small mark at the row's end:** a crown for the owner, a shield for a moderator (Burak's choice, over the word under the name and over leaving it). The word is in its title, is read by screen readers, and stays on the person's card and in settings.

**In a header the name gives way,** never the tools. The whole name is in its title.

**What is cut has the whole in its title:** names and usernames in side lists, headers, the members' column and table, requests, the user's own panel.

**Deleting an event stays at the end of the first row;** the other buttons wrap among themselves.

**With larger text an event's day has a row of its own,** the start and the end share the next.

**Durations of slow mode come from the word files,** with each language's plural forms. The sentences around them were reworded where a case would not fit ("раз в 1 минута"). The scan for English in code knows the new form.

Not changed: what a menu says may take two lines; the search field's hint may be cut at the largest text.

## Checked by

E2E "full lists and large text": the header, the lobby, the members' column, a person's card, events, the list of members, the log in four languages, deleting an account. Each fix was taken back once to see it fail. Unit tests for the durations and the scan.
