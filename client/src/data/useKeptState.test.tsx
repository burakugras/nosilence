// SPDX-License-Identifier: AGPL-3.0-only
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { recall } from './memoryCache'
import { useKeptState } from './useKeptState'

describe('useKeptState', () => {
  it('starts empty, then from what was kept the last time', () => {
    const first = renderHook(() => useKeptState<string[]>('bans:c1'))
    expect(first.result.current[0]).toBeUndefined()
    act(() => first.result.current[1](['ana']))
    first.unmount()

    const again = renderHook(() => useKeptState<string[]>('bans:c1'))
    expect(again.result.current[0]).toEqual(['ana'])
  })

  it('keeps what a function update makes', () => {
    const { result } = renderHook(() => useKeptState<number>('count'))
    act(() => result.current[1](1))
    act(() => result.current[1]((n) => (n ?? 0) + 1))
    expect(result.current[0]).toBe(2)
    expect(recall('count')).toBe(2)
  })

  it('shows the new key’s value, and a late answer for the old key does not show', () => {
    const { result, rerender } = renderHook(({ key }) => useKeptState<string>(key), {
      initialProps: { key: 'a' },
    })
    act(() => result.current[1]('for a'))
    const setForA = result.current[1]

    rerender({ key: 'b' })
    expect(result.current[0]).toBeUndefined()
    act(() => result.current[1]('for b'))

    // The answer for "a" comes last: kept under "a", not shown under "b".
    act(() => setForA('late for a'))
    expect(result.current[0]).toBe('for b')
    expect(recall('a')).toBe('late for a')

    rerender({ key: 'a' })
    expect(result.current[0]).toBe('late for a')
  })
})
