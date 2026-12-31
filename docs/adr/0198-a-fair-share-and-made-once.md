# 0198: A fair share of the server, and things made once

Date: 2026-12-31

## Context

The tenth robustness round asked three questions, each tried on the running app.

1. **Can one person fill the server?** Things were limited one by one (ADR 0009, 0183, 0191), but not all of them, and nothing limited everything together. One account asking for its own data export 80 times at once, again and again, made another person wait up to 4 seconds for a page; 4 of 12 of their requests failed with a 500. An export reads everything the user ever wrote. Also without a limit: joining and leaving through one invite (each leaving asks for a new message key, which is sealed to every member), changes that every member's app hears of (channels, events, interest in an event, timeouts), communities joined, and devices signed in.
2. **Is anything besides messages made twice when an answer is lost?** Yes: a scheduled message, an event, a community, a channel, a category and a group. ADR 0196 left this open.
3. **Odd files.** Misleading names, wrong types and broken files were already handled. A picture that is huge once drawn was not: a PNG of 30 KB that is 16,000 pixels each way took over a gigabyte of memory in the browser of everyone who opened the channel. Files are encrypted, so the server cannot look; the app that opens them must.

## Decision

**A fair share.** New rules, all configuration:

| Rule | Limit | For |
| --- | --- | --- |
| `request` | 600 in 10 s | everything a signed-in user asks for, together |
| `data_export` | 5 an hour | downloads of all of one's data |
| `community_change` | 100 a minute | changes every member's app hears of |
| `community_join` | 20 in 10 min | joins through invites (a second click does not count) |
| `max_joined` | 200 | communities one is in |
| `max_sessions` | 100 | devices signed in to one account; the longest unused is signed out |

**Made once.** `Nosilence.Once` takes over what ADR 0196 did for messages. The app gives what it makes a number (`client_id`); the number is kept with the row under a unique index, in six more tables. Asked again with it, the server answers with what was made, even if the user has reached a limit since. A number finds only what is the user's own (a channel or a category: the community's, for those who may make them), and is never told to others. In the app `makeOnce` gives the number and keeps it until the server answered, for ten minutes: a second press, or one after a lost answer, asks with the same number. These requests are now also asked again by themselves, as reading is.

**Pictures are measured before they are drawn.** `attachments/pictureSize.ts` reads the size from the start of a PNG, JPEG, GIF, WebP, BMP or AVIF. Over 25 megapixels, or of no known kind, it is not drawn: "Could not open". The app itself sends at most 2048 pixels on a side; a GIF, BMP or AVIF of the user's own that is too large goes as a file to save. The picture of a link's page is measured too, before the sender's app makes it small.

## Considered

- **An id chosen by the app as the row's own id** needs no new column. But the id of a deleted community could then be used again, while other apps still hold keys and settings under it.
- **Keeping whole answers for a while** (an idempotency key) works for any request, but in memory it is lost in just the case it is for, a server that restarts, and in the database it would store the answers' contents.
- **Only per-feature limits**, without `request`: the next expensive page would again be forgotten.
- **Letting the server check pictures**: it only has encrypted bytes, and that stays so.

## Not changed

- An invite or a webhook whose answer was lost can still be made twice. Its link is shown once and only its hash is kept, so the server cannot answer again. The unused one can be revoked.
- `request` counts per account. A flood without an account, or from many, is for the proxy in front of the server.

## Proof

Under the same flood the other person's 24 requests were all answered. Server tests `fair_share_test.exs`, client tests `makeOnce.test.ts` and `pictureSize.test.ts`, end-to-end scenario 125 "fair and once".
