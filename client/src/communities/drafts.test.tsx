// SPDX-License-Identifier: AGPL-3.0-only
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { draftKey, draftOf, forgetDrafts, useDraft, useDraftPlaces } from './drafts'

describe('drafts (ADR 0158)', () => {
  it('stay with their place, a thread apart from its channel', () => {
    const channel = renderHook(() => useDraft(draftKey('c1')))
    const thread = renderHook(() => useDraft(draftKey('c1', 'm1')))
    act(() => channel.result.current.setText('half a'))
    act(() => channel.result.current.setText((t) => `${t} line`))
    act(() => thread.result.current.setText('aside'))
    channel.unmount()
    const again = renderHook(() => useDraft(draftKey('c1')))
    expect(again.result.current.text).toBe('half a line')
    expect(thread.result.current.text).toBe('aside')
  })

  it('a message sent after the user left empties the box they come back to', () => {
    const first = renderHook(() => useDraft('c1'))
    act(() => first.result.current.setText('on its way'))
    const { setText } = first.result.current
    first.unmount()
    const back = renderHook(() => useDraft('c1'))
    act(() => setText((t) => (t === 'on its way' ? '' : t)))
    expect(back.result.current.text).toBe('')
  })

  it('lists the places with something written, the same list while typing goes on', () => {
    const places = renderHook(() => useDraftPlaces())
    const { result } = renderHook(() => useDraft('c1'))
    act(() => result.current.setText('   '))
    expect(places.result.current.has('c1')).toBe(false)
    act(() => result.current.setText('a'))
    const one = places.result.current
    expect([...one]).toEqual(['c1'])
    act(() => result.current.setText('ab'))
    expect(places.result.current).toBe(one)
    act(() => result.current.setText(''))
    expect(places.result.current.size).toBe(0)
  })

  it('go on signing out', () => {
    const { result } = renderHook(() => useDraft('c1'))
    act(() => result.current.setText('secret'))
    act(() => forgetDrafts())
    expect(result.current.text).toBe('')
    expect(draftOf('c1').text).toBe('')
  })
})
