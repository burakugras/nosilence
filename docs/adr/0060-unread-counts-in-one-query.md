# ADR 0060: Unread and mention counts in one query

- Status: accepted
- Date: 2026-12-11

## Context

The communities list (`GET /api/communities`), the quick switcher's places
(`GET /api/places`), a community's page and the conversations list show how
many messages are unread (and, for channels, how many mention the user), each
counted up to 100 (ADR 0018). The counts were made with one query per channel
and kind, and one per conversation: about two queries for every text channel
of every community the user is in, run one after another.

Measured on the development stack (median of five, the E2E account):

| Channels | `/api/communities` | `/api/places` | `/api/conversations` |
| -------- | ------------------ | ------------- | -------------------- |
| 44       | 167 ms             | 156 ms        | 108 ms               |
| 244      | 446 ms             | 434 ms        | 86 ms                |

The time grew with the number of channels. Burak chose to batch the queries
over keeping stored counters (fast reads, but every message would update every
member's row, and deletes, blocks, threads and mention rules make counters
drift) or adding a cache on top.

## Decision

`Messaging.count_each(ids, limited)` makes one query for any number of ids:
the ids are unnested (`unnest($1::uuid[])`), and the per-id query `limited`
(which refers to the id as `parent_as(:each).id` and keeps its own
`LIMIT 100`) runs for each as a `LEFT JOIN LATERAL` subquery; the rows are
counted per id. Every id gets an entry, 0 where nothing is unread; repeated
ids are counted once.

`unread_counts/2`, `mention_counts/2` and the conversations' unread counts use
it with the same conditions as before, so the numbers do not change, and the
same index (`messages (channel_id, seq)`) serves each lateral subquery.

## Consequences

| Channels | `/api/communities` | `/api/places` | `/api/conversations` |
| -------- | ------------------ | ------------- | -------------------- |
| 44       | 50 ms              | 48 ms         | 50 ms                |
| 244      | 54 ms              | 52 ms         | 50 ms                |

- The lists take about the same time whatever the number of channels; at 244
  channels about 8 times faster than before.
- A test counts the queries (`unread_counts_test.exs`): one for all channels'
  unread counts, two for mentions (the blocked list, then the counts).
- Each count still reads up to 100 messages per channel; a very large number
  of channels with 100+ unread each would show up as one slower query, which
  is where stored counters could come back.
