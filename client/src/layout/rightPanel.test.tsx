// SPDX-License-Identifier: AGPL-3.0-only
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { setInboxOpen } from '../inbox/inboxStore'
import { setSavedOpen } from '../saved/savedStore'
import { closeSearch, openSearch } from '../search/searchStore'
import { closeRightPanels, useRightPanelOpen } from './rightPanel'

describe('one panel on the right (ADR 0092)', () => {
  afterEach(() => act(() => closeRightPanels()))

  it('sees search results, Saved and the inbox', () => {
    const { result } = renderHook(() => useRightPanelOpen('c1'))
    expect(result.current).toBe(false)
    act(() => setInboxOpen(true))
    expect(result.current).toBe(true)
    act(() => setInboxOpen(false))
    act(() => setSavedOpen(true))
    expect(result.current).toBe(true)
    act(() => setSavedOpen(false))
    act(() => openSearch({ kind: 'community', id: 'c1' }, 'snacks'))
    expect(result.current).toBe(true)
    act(() => closeSearch())
    expect(result.current).toBe(false)
  })

  it("leaves out another community's search and the conversations'", () => {
    const { result } = renderHook(() => useRightPanelOpen('c1'))
    act(() => openSearch({ kind: 'community', id: 'c2' }, 'snacks'))
    expect(result.current).toBe(false)
    act(() => openSearch({ kind: 'conversations' }, 'snacks'))
    expect(result.current).toBe(false)
  })

  it('closes all three when a thread opens', () => {
    const { result } = renderHook(() => useRightPanelOpen('c1'))
    act(() => {
      setInboxOpen(true)
      setSavedOpen(true)
      openSearch({ kind: 'community', id: 'c1' }, 'snacks')
    })
    act(() => closeRightPanels())
    expect(result.current).toBe(false)
  })
})
