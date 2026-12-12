// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { forgetKept, keep, KEPT, recall } from './memoryCache'

describe('the memory cache', () => {
  it('gives back what was kept, the latest value', () => {
    keep('a', 1)
    keep('a', 2)
    expect(recall('a')).toBe(2)
    expect(recall('b')).toBeUndefined()
  })

  it('lets the least recently used go past its size', () => {
    for (let i = 0; i < KEPT; i++) keep(`k${i}`, i)
    keep('k0', 0) // used again: now the newest
    keep('extra', 1)
    expect(recall('k0')).toBe(0)
    expect(recall('k1')).toBeUndefined()
    expect(recall('extra')).toBe(1)
  })

  it('forgets everything on sign out', () => {
    keep('a', 1)
    forgetKept()
    expect(recall('a')).toBeUndefined()
  })
})
