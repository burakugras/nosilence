// SPDX-License-Identifier: AGPL-3.0-only
import { act, renderHook, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { usePages } from './usePages'

type Answer = { items: number[]; next: string | null }

/** A list of `all`, three at a time; `next` is the last one given. */
const pager = (all: () => number[]) =>
  vi.fn(async (before?: string): Promise<Answer> => {
    const rest = all().filter((n) => !before || n < Number(before))
    return { items: rest.slice(0, 3), next: rest.length > 3 ? String(rest[2]) : null }
  })

function show(first: (before?: string) => Promise<Answer>) {
  return renderHook(
    ({ page, version }) => {
      const [items, setItems] = useState<number[]>([])
      const pages = usePages({
        page,
        version,
        show: (list: number[], more) => setItems((all) => (more ? [...all, ...list] : list)),
      })
      return { ...pages, items }
    },
    { initialProps: { page: first, version: 0 } },
  )
}

describe('a list in pages (ADR 0214)', () => {
  it('asked for again, it goes as far as it had been loaded', async () => {
    let all = [9, 8, 7, 6, 5, 4, 3, 2, 1]
    const page = pager(() => all)
    const { result, rerender } = show(page)
    await waitFor(() => expect(result.current.items).toEqual([9, 8, 7]))
    await act(() => result.current.more())
    expect(result.current.items).toEqual([9, 8, 7, 6, 5, 4])

    // One went, one came: the reader stays two pages down.
    all = [10, 9, 7, 6, 5, 4, 3, 2, 1]
    rerender({ page, version: 1 })
    await waitFor(() => expect(result.current.items).toEqual([10, 9, 7, 6, 5, 4]))
    await act(() => result.current.more())
    expect(result.current.items).toEqual([10, 9, 7, 6, 5, 4, 3, 2, 1])
    expect(result.current.next).toBeNull()
  })

  it('another list starts with its first page, and a late answer is let go', async () => {
    let answer: (a: Answer) => void = () => {}
    const slow = vi.fn((before?: string) =>
      before
        ? new Promise<Answer>((resolve) => (answer = resolve))
        : Promise.resolve({ items: [3, 2], next: '2' }),
    )
    const other = pager(() => [70, 60, 50, 40])
    const { result, rerender } = show(slow)
    await waitFor(() => expect(result.current.next).toBe('2'))
    let more = Promise.resolve()
    act(() => void (more = result.current.more()))
    rerender({ page: other, version: 0 })
    await waitFor(() => expect(result.current.items).toEqual([70, 60, 50]))
    await act(async () => {
      answer({ items: [1], next: 'wrong' })
      await more
    })
    expect(result.current.items).toEqual([70, 60, 50])
    expect(result.current.next).toBe('50')
    expect(result.current.loadingMore).toBe(false)
  })

  it('what could not be loaded is said, and asked for again', async () => {
    let fails = true
    const page = vi.fn(async (before?: string): Promise<Answer> => {
      if (before && fails) throw new Error('offline')
      return before ? { items: [1], next: null } : { items: [2], next: '2' }
    })
    const { result } = show(page)
    await waitFor(() => expect(result.current.next).toBe('2'))
    await act(() => result.current.more())
    expect(result.current.error).toBeInstanceOf(Error)
    expect(result.current.items).toEqual([2])
    fails = false
    await act(() => result.current.more())
    expect(result.current.items).toEqual([2, 1])
  })
})
