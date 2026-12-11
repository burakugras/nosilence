// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import type { Message } from '../api/messages'
import {
  LIVE_SLACK,
  MAX_LOADED,
  merge,
  reconcile,
  withNewer,
  withOlder,
  withoutOldest,
} from './messageHistory'

const m = (n: number): Message => ({
  id: `id-${String(n).padStart(3, '0')}`,
  seq: n,
  channel_id: 't1',
  text: `m${n}`,
  author: null,
  inserted_at: `2026-11-19T10:00:${String(n).padStart(2, '0')}.000000Z`,
})
const texts = (ms: Message[]) => ms.map((x) => x.text)

describe('message history', () => {
  it('merge keeps time order and drops duplicates', () => {
    expect(texts(merge([m(1), m(3)], [m(2), m(3)]))).toEqual(['m1', 'm2', 'm3'])
  })

  it('after a reconnect, adds missed messages and drops ones deleted meanwhile', () => {
    const current = { messages: [m(1), m(2), m(3), m(4)], hasMore: true }
    const page = { messages: [m(2), m(4), m(5)], has_more: true }
    // m3 was deleted while offline; m1 is older than the page and stays.
    expect(texts(reconcile(current, page).messages)).toEqual(['m1', 'm2', 'm4', 'm5'])
    expect(reconcile(current, page).hasMore).toBe(true)
  })

  it('starts again from the latest page when too much was missed', () => {
    const current = { messages: [m(1), m(2)], hasMore: false }
    const page = { messages: [m(10), m(11)], has_more: true }
    expect(reconcile(current, page)).toEqual({ messages: [m(10), m(11)], hasMore: true })
  })

  it('an empty channel empties the list', () => {
    expect(
      reconcile({ messages: [m(1)], hasMore: false }, { messages: [], has_more: false }),
    ).toEqual({ messages: [], hasMore: false })
  })

  describe('at most MAX_LOADED messages (ADR 0061)', () => {
    const range = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => m(from + i))
    const seqs = (ms: Message[]) => [ms[0].seq, ms[ms.length - 1].seq, ms.length]

    it('loading older lets the newest go, which can then be loaded again', () => {
      const current = { messages: range(51, 50 + MAX_LOADED), hasMore: true }
      const next = withOlder(current, { messages: range(1, 50), has_more: false })
      expect(seqs(next.messages)).toEqual([1, MAX_LOADED, MAX_LOADED])
      expect(next).toMatchObject({ hasMore: false, hasNewer: true })
    })

    it('loading older below the limit keeps everything', () => {
      const next = withOlder(
        { messages: range(51, 100), hasMore: true },
        {
          messages: range(1, 50),
          has_more: false,
        },
      )
      expect(seqs(next.messages)).toEqual([1, 100, 100])
      expect(next.hasNewer).toBeUndefined()
    })

    it('loading newer lets the oldest go, and reaching the present says so', () => {
      const current = { messages: range(1, MAX_LOADED), hasMore: false, hasNewer: true }
      const page = { messages: range(MAX_LOADED + 1, MAX_LOADED + 50), has_more: true }
      const next = withNewer(current, { ...page, has_newer: false })
      expect(seqs(next.messages)).toEqual([51, MAX_LOADED + 50, MAX_LOADED])
      expect(next).toMatchObject({ hasMore: true, hasNewer: false })
    })

    it('live messages at the present: the oldest go only past the slack', () => {
      const full = { messages: range(1, MAX_LOADED + LIVE_SLACK), hasMore: false }
      expect(withoutOldest(full, 1000)).toBeNull()
      const over = { messages: range(1, MAX_LOADED + LIVE_SLACK + 1), hasMore: false }
      // Never what is on screen or below it.
      expect(withoutOldest(over, 0)).toBeNull()
      expect(seqs(withoutOldest(over, 10)!.messages)).toEqual([
        11,
        MAX_LOADED + LIVE_SLACK + 1,
        MAX_LOADED + LIVE_SLACK - 9,
      ])
      const next = withoutOldest(over, 1000)!
      expect(seqs(next.messages)).toEqual([LIVE_SLACK + 2, MAX_LOADED + LIVE_SLACK + 1, MAX_LOADED])
      expect(next.hasMore).toBe(true)
    })
  })
})
