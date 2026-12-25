// SPDX-License-Identifier: AGPL-3.0-only
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { communitySource } from './sources'

const asked: unknown[] = []
vi.mock('../api/search', () => ({
  searchCommunity: (...args: unknown[]) => {
    asked.push(args)
    return Promise.resolve({ results: [], has_more: false })
  },
  searchConversations: () => Promise.resolve({ results: [], has_more: false }),
}))
// A community with nothing sealed yet: no key to fingerprint words with.
vi.mock('../keys/sealedMessages', () => ({
  searchTokens: () => Promise.resolve({}),
  openMessage: () => Promise.reject(new Error('nothing to open')),
}))

describe('communitySource (ADR 0098)', () => {
  // Each test reads only what it asked: the order they run in does not matter.
  beforeEach(() => {
    asked.length = 0
  })

  it('words with no key to fingerprint them find nothing, without asking the server', async () => {
    await expect(communitySource('c1')('hello')).resolves.toEqual({ hits: [], hasMore: false })
    expect(asked).toEqual([])
  })

  it('a filter alone still asks the server', async () => {
    await communitySource('c1')('from:@ayse')
    expect(asked).toHaveLength(1)
  })
})
