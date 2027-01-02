# 0214: Only what is there

Date: 2027-01-02

Amends: [ADR 0025](0025-message-search.md) (pages of results), [ADR 0101](0101-polish-round-13.md) (what is asked again once the connection is back)

## Context

A twenty-first round for sturdiness asked whether what the app counts, orders, pages, times and draws is right. Each flaw was made to happen first.

**Counted as new, and not new**

1. Who joined a community had every message written before them as unread, and every old @everyone as a mention and in the badge of the inbox.
2. Who was added to a group had the calls of before as missed.
3. Following a thread again counted the replies written while it was not followed.
4. Someone blocked who joined a group post raised the badge of the inbox of who blocked them.
5. A deleted message whose thread remains counted as unread.

**Pages that stop**

6. The next page of a channel's history, of a search, of saved messages and of the inbox was asked for by the row last shown. Once that row was deleted, the answer was an error, and there was no way on.
7. Search knows only the first letters of words; the app checks the rest after opening what it got. A page of which nothing remained said "nothing found" although later pages had matches.
8. Any change in the saved messages or the inbox threw a reader who had loaded more back to the first page, and a filter changed while a page was on its way mixed the two lists.

**Drawn, and not there**

9. What was deleted while the app was offline stayed on the screen, if it was in the part loaded before the latest page.
10. A message deleted while a page with it was on its way came back with the page.

**Kept, and of no use**

11. Reminders that had gone off were never deleted.

## Decision

**Who joins a community starts caught up with it.** What was written before is there to read and is not news. The same goes for who comes back; a read position never moves back. A mention of everyone is for who was a member then, and a call is missed by who was in the group then.

The old messages of a *group* still count as unread for someone added to it: one is added by a friend and does not join on one's own, and the count is the sign that it happened.

**A page is asked for by a place, not by a row.** Lists by time give a mark (`next`), the time and the id of the last row; history takes a message's `seq`. Neither needs the row to be there. A mark tells nothing the page did not, and the access is checked anew for every page. Search still takes the id of a message, since apps before this one send it.

**A page with nothing in it asks for the next**, five in a row at most, and then leaves it to the button.

**Lists that grow are read anew as far as they were loaded**, by one piece of code for both lists. An answer to an earlier question is dropped.

**Once back, the app asks again for all it shows**, not only for the latest page, and takes away what is no longer there, its opened files included. What it was told is deleted is remembered while a page is on its way.

**Reminders that went off are deleted after 30 days**, as far as the inbox goes back (ADR 0049).

## What follows

Unread counts that someone has from before this update stay until they open the channel. The server must be updated before the app, which now asks for pages by `seq` and `next`.

After a reconnect a long history loaded by scrolling costs a request for each of its pages.

## Tried too, and sound

- Repeating events: 4 rules in 14 time zones, with about 350 starts and 30 times each, over the changes to and from summer time.
- Texts of 2,000 characters made to be slow, through formatting, mentions, the word filter, the search highlight and the link card.
- Long timers, polls counted with many votes at once, and the clock of the rate limits.

## Checked by

Server tests (`what_counts_test.exs`) and client tests (`usePages`, `TextChannel.gone`, the search sources), seen failing on the old code. In the browser (scenario 139): a newcomer without a badge for an old @everyone and with one for a new one; an old message deleted while the connection is cut, gone once it is back.
