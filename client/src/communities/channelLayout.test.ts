// SPDX-License-Identifier: AGPL-3.0-only
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Channel } from '../api/communities'
import {
  groups,
  layoutOf,
  moveCategory,
  moveChannel,
  toggleCategory,
  useCollapsedCategories,
} from './channelLayout'

const text = (id: string, category_id: string | null): Channel => ({
  id,
  name: id,
  kind: 'text',
  capacity: null,
  category_id,
})
const voice = (id: string, category_id: string | null): Channel => ({
  id,
  name: id,
  kind: 'voice',
  capacity: 8,
  category_id,
})

const cats = [
  { id: 'T', name: 'Text channels' },
  { id: 'V', name: 'Voice channels' },
]
const list = groups(cats, [text('a', null), text('b', 'T'), text('c', 'T'), voice('v', 'V')])
const ids = (g: ReturnType<typeof groups> | null) =>
  g?.map((x) => `${x.category?.id ?? '-'}:${x.channels.map((c) => c.id).join('')}`).join(' ')

describe('channel layout (ADR 0036)', () => {
  it('channels without a category first, then every category, empty ones too', () => {
    expect(ids(list)).toBe('-:a T:bc V:v')
    expect(ids(groups([...cats, { id: 'E', name: 'Empty' }], [text('x', 'gone')]))).toBe(
      '-:x T: V: E:',
    )
  })

  it('a channel moves within its category, into another, or out of all', () => {
    expect(ids(moveChannel(list, 'c', 'T', 'b'))).toBe('-:a T:cb V:v')
    expect(ids(moveChannel(list, 'b', 'V'))).toBe('-:a T:c V:vb')
    expect(ids(moveChannel(list, 'v', null, 'a'))).toBe('-:va T:bc V:')
    // A voice channel and a text channel share a category.
    expect(ids(moveChannel(list, 'v', 'T', 'c'))).toBe('-:a T:bvc V:')
    // Nothing changes: nothing to save.
    expect(moveChannel(list, 'c', 'T')).toBeNull()
    expect(moveChannel(list, 'b', 'T', 'b')).toBeNull()
  })

  it('a category moves before another or to the end', () => {
    expect(ids(moveCategory(list, 'V', 'T'))).toBe('-:a V:v T:bc')
    expect(ids(moveCategory(list, 'T'))).toBe('-:a V:v T:bc')
    expect(moveCategory(list, 'V')).toBeNull()
  })

  it('the whole layout to save', () => {
    expect(layoutOf(moveChannel(list, 'a', 'V')!)).toEqual({
      categories: ['T', 'V'],
      channels: [
        { id: 'b', category_id: 'T' },
        { id: 'c', category_id: 'T' },
        { id: 'v', category_id: 'V' },
        { id: 'a', category_id: 'V' },
      ],
    })
  })

  it('collapsing is remembered on this device', () => {
    const { result } = renderHook(() => useCollapsedCategories())
    act(() => toggleCategory('T'))
    expect(result.current.has('T')).toBe(true)
    expect(localStorage.getItem('nosilence.collapsedCategories')).toBe('["T"]')
    act(() => toggleCategory('T'))
    expect(result.current.has('T')).toBe(false)
  })
})
