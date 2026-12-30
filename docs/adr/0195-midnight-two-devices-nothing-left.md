# 0195: Midnight, two devices, nothing left

Date: 2026-12-30

## Context

The eighth round of looking for weak places asked what happens when the calendar
turns, whether two devices of one person keep in step, and what a deletion
leaves behind. Each was tried on the running app or server first. It found:

- **Conversations nobody is in stayed for ever.** When both people of a direct
  conversation had deleted their accounts, the conversation, its sealed messages
  and its keys stayed on the server.
- **Deleting an account told of things before they were saved.** The files of the
  user's communities were deleted, and members heard that the community was gone,
  inside the transaction. Had it been undone (someone made them an owner at that
  moment, the database went away), the community would have been back without its
  pictures and sounds.
- **What was read on one device stayed unread on the other**, for channels,
  threads and conversations, until something else made it load again.
- **A new name or language** showed on the other device only after a reload, and
  so did the username, the privacy choices and two-factor verification.
- **An app left open over midnight** went on saying "Today" about yesterday's
  messages.
- **"Tomorrow" was 24 hours from now.** Early on the day of 25 hours that is still
  the same day.
- **A device that cannot tell its time zone** calls it `Etc/Unknown`, and its
  repeating events were refused.
- The test of ADR 0194 that counts queries wrote no replies in threads: it named
  the parameter wrongly.

Tried and sound: the server knows the other 425 time zones a browser may name;
repeating events over the change of clocks; a community deleted with its owner
is named in no table; joining and leaving a community shows on the other device
at once; every list still asks a fixed number of queries, with threads. Read in
the code, not tried again: ended events, statistics and logs are cleaned up, and
friends, pins, saved messages, reminders, notification levels, the inbox, the
picture and the status already tell the user's other apps.

## Decision

- **A conversation goes with its last member**, in the same transaction. When both
  leave at the same moment neither sees the other gone, so the daily clean-up
  looks for such conversations too, and takes those left from before.
- **News waits for the commit.** `Repo.settled/1` is a transaction in which live
  events and file deletions are held (`Repo.after_commit/1`) and happen once it is
  saved, or never. Events and storage hold themselves, so code called inside needs
  to know nothing. The files are noted as left over in the same transaction: a
  server that stops right after it forgets none.
- **The user's own apps hear what was read**: `channel_read`, `thread_read` and
  `conversation_read`, on the user's own topic, only when the position moved. An app
  loads the counts again only if it shows some there, so the one that was reading
  does nothing.
- **`account_changed` says that, not what.** The app asks for its account again, as
  it does after it was not connected. What an account holds is not sent around.
- **One day for all screens** (`data/today.ts`): one timer, to the next midnight, and
  a look when the app is in sight again.

A test looks for a deleted account's id in every table there is, and for any row
left when everyone has gone: a new table that forgets to clean up fails it.

## Consequences

- An id stays where it belongs to someone else: in the key of a conversation the
  other person still has, and in others' messages that mention them.
- Other people never learn what someone has read: there are no read receipts, and
  these events do not make any.
- Older apps ignore the new events and behave as before.
