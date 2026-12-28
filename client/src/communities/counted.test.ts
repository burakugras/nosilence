// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { channelCounts } from './counted'

const came = (seq: number, more = {}) => ({
  channel: 'news',
  seq,
  unread: true,
  mention: false,
  ...more,
})
const nothing = { unread: false, mention: false }

describe('a message counts once (ADR 0175)', () => {
  it('an event for a message the count has adds nothing; the next one does', () => {
    const counts = channelCounts()
    const load = counts.load()
    load.answered([{ id: 'news', unread: 2, unread_to: 9, mentions: 1, mentions_to: 7 }])
    load.done()
    expect(counts.arrived(came(9))).toEqual(nothing)
    // Each count goes as far as its own newest message.
    expect(counts.arrived(came(8, { mention: true }))).toEqual({ unread: false, mention: true })
    expect(counts.arrived(came(10, { mention: true }))).toEqual({ unread: true, mention: true })
  })

  it('a count made before a message does not take it off again', () => {
    const counts = channelCounts()
    const load = counts.load()
    counts.arrived(came(4))
    counts.arrived(came(5, { mention: true }))
    // It has the first of them.
    expect(load.answered([{ id: 'news', unread: 1, unread_to: 4 }, { id: 'other' }])).toEqual({
      unread: { news: 2, other: 0 },
      mentions: { news: 1, other: 0 },
    })
  })

  it('only what came during a load is added to its answer', () => {
    const counts = channelCounts()
    const first = counts.load()
    counts.arrived(came(1))
    const second = counts.load()
    counts.arrived(came(2))
    first.done()
    // The first was read meanwhile, on another device: nothing unread is left of it.
    expect(second.answered([{ id: 'news', unread: 0, unread_to: null }]).unread).toEqual({
      news: 1,
    })
    second.done()
    const third = counts.load()
    expect(third.answered([{ id: 'news', unread: 0, unread_to: null }]).unread).toEqual({ news: 0 })
  })

  it('what came in a channel that was then opened is read', () => {
    const counts = channelCounts()
    const load = counts.load()
    counts.arrived(came(3, { mention: true }))
    counts.opened('news')
    expect(load.answered([{ id: 'news' }])).toEqual({ unread: { news: 0 }, mentions: { news: 0 } })
  })
})
