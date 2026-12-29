// SPDX-License-Identifier: AGPL-3.0-only
// The page at an address is fetched with the start (ADR 0187).
import { afterEach, expect, it, vi } from 'vitest'
import { fetchPageOf, pages } from './pages'

afterEach(() => vi.restoreAllMocks())

it('fetches only what the address shows, and a failure is nobody’s yet', async () => {
  const asked: string[] = []
  for (const name of Object.keys(pages) as (keyof typeof pages)[])
    vi.spyOn(pages, name).mockImplementation((): Promise<never> => {
      asked.push(name)
      return Promise.reject(new Error('offline'))
    })
  const at = (path: string) => {
    asked.length = 0
    fetchPageOf(path)
    return [...asked].sort()
  }
  expect(at('/')).toEqual([])
  expect(at('/friends')).toEqual(['friends'])
  expect(at('/messages')).toEqual([])
  expect(at('/messages/1')).toEqual(['conversation'])
  expect(at('/c/1/2')).toEqual(['communityMain', 'communitySidebar', 'membersColumn'])
  // An unheard rejection would fail this test.
  await new Promise((resolve) => setTimeout(resolve, 0))
})
