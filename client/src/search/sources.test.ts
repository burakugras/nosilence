// SPDX-License-Identifier: AGPL-3.0-only
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { communitySource } from './sources'

const asked: unknown[][] = []
/** The pages the server gives, in order, and the tokens the words have. */
let pages: { results: unknown[]; has_more: boolean; next: string | null }[] = []
let tokens: Record<string, string[]> = {}
vi.mock('../api/search', () => ({
  searchCommunity: (...args: unknown[]) => {
    asked.push(args)
    return Promise.resolve(pages.shift() ?? { results: [], has_more: false, next: null })
  },
  searchConversations: () => Promise.resolve({ results: [], has_more: false, next: null }),
}))
vi.mock('../keys/sealedMessages', () => ({
  searchTokens: () => Promise.resolve(tokens),
  openMessage: (_place: unknown, m: unknown) => Promise.resolve(m),
}))

const result = (id: string, text: string) => ({
  id,
  text,
  author: null,
  inserted_at: '2027-01-02T10:00:00Z',
  channel: { id: 't1', name: 'general' },
})
const page = (next: string | null, ...results: unknown[]) => ({ results, has_more: !!next, next })

// Each test reads only what it asked: the order they run in does not matter.
beforeEach(() => {
  asked.length = 0
  pages = []
  tokens = {}
})

describe('communitySource (ADR 0098)', () => {
  // A community with nothing sealed yet: no key to fingerprint words with.
  it('words with no key to fingerprint them find nothing, without asking the server', async () => {
    await expect(communitySource('c1')('hello')).resolves.toEqual({ hits: [], next: null })
    expect(asked).toEqual([])
  })

  it('a filter alone still asks the server', async () => {
    await communitySource('c1')('from:@ayse')
    expect(asked).toHaveLength(1)
  })
})

describe('a page with nothing in it once it is opened (ADR 0214)', () => {
  // The server's fingerprint covers twelve letters, the same for both words.
  const near = result('n', 'değerlendirmek')
  const wanted = result('w', 'değerlendirmeler bitti')
  beforeEach(() => (tokens = { 1: ['x'] }))

  it('leads on to the next one that has something', async () => {
    pages = [page('a', near), page('b', near), page('c', wanted)]
    const found = await communitySource('c1')('değerlendirmeler')
    expect(found.hits.map((h) => h.id)).toEqual(['w'])
    expect(found.next).toBe('c')
    expect(asked.map((a) => a[3])).toEqual([undefined, 'a', 'b'])
  })

  it('ends at the last page, and stops after a few to be asked on', async () => {
    pages = [page('a', near), page(null, near)]
    expect(await communitySource('c1')('değerlendirmeler')).toEqual({ hits: [], next: null })

    asked.length = 0
    pages = Array.from({ length: 9 }, (_, i) => page(`p${i}`, near))
    expect(await communitySource('c1')('değerlendirmeler')).toEqual({ hits: [], next: 'p4' })
    expect(asked).toHaveLength(5)
  })
})
