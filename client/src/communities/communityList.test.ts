// SPDX-License-Identifier: AGPL-3.0-only
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { CommunitySummary } from '../api/communities'
import { keep, recall } from '../data/memoryCache'
import { emitUserEventForTests } from '../gateway/userLive'
import {
  dropCommunity,
  followCommunities,
  leftCommunity,
  setCommunityUnread,
  useCommunityList,
} from './communityList'

/** A list load the test answers when it chooses. */
function loads() {
  const pending: ((list: CommunitySummary[]) => void)[] = []
  const load = () => new Promise<CommunitySummary[]>((resolve) => pending.push(resolve))
  return { load, pending }
}

const named = (name: string): CommunitySummary[] => [{ id: 'c1', name, role: 'member' }]

let stop: (() => void) | undefined
afterEach(() => stop?.())

describe('the rail list', () => {
  it('a community the user is no longer in goes, with all kept of it (ADR 0192)', async () => {
    const { load, pending } = loads()
    stop = followCommunities(load)
    const { result } = renderHook(() => useCommunityList())
    await act(async () => pending[0]([...named('Ekip'), { id: 'c2', name: 'B', role: 'member' }]))
    keep('messages:x', ['secret'], 'c1')
    keep('messages:y', ['still'], 'c2')
    act(() => emitUserEventForTests('community_left', { community_id: 'c1' }))
    expect(result.current?.map((c) => c.id)).toEqual(['c2'])
    expect(recall('messages:x')).toBeUndefined()
    expect(recall('messages:y')).toEqual(['still'])
  })

  it('asks again when a channel was read on another device, once for several', async () => {
    const { load, pending } = loads()
    stop = followCommunities(load)
    const { result } = renderHook(() => useCommunityList())
    const two = (unread: number): CommunitySummary[] => [
      { id: 'c1', name: 'A', role: 'member', unread },
      { id: 'c2', name: 'B', role: 'member', unread: 4 },
    ]
    await act(async () => pending[0](two(2)))
    const read = (community_id: string) =>
      act(() => emitUserEventForTests('channel_read', { community_id, channel_id: 'x', seq: 1 }))
    read('c1')
    read('c1')
    await waitFor(() => expect(pending).toHaveLength(2))
    // The one on screen counts for itself: an answer from the server that has
    // not heard of what was just read here does not undo it.
    act(() => setCommunityUnread('c2', 0))
    await act(async () => pending[1](two(0)))
    expect(result.current?.map((c) => c.unread)).toEqual([0, 0])
    // Nothing unread there, or on screen: no load.
    read('c1')
    read('c2')
    await new Promise((r) => setTimeout(r, 400))
    expect(pending).toHaveLength(2)
    leftCommunity('c2')
  })

  it('counts again when something was deleted, and no reply of a thread (ADR 0215)', async () => {
    const { load, pending } = loads()
    stop = followCommunities(load)
    const { result } = renderHook(() => useCommunityList())
    const one = (unread: number): CommunitySummary[] => [
      { id: 'c1', name: 'A', role: 'member', unread },
    ]
    await act(async () => pending[0](one(0)))
    // Nothing counted: nothing to ask.
    act(() => emitUserEventForTests('messages_gone', { ids: ['x'] }))
    const notice = { community_id: 'c1', channel_id: 't1', mentioned: false }
    act(() => emitUserEventForTests('notify', { ...notice, seq: 8, thread_id: 'root' }))
    expect(result.current?.[0].unread).toBe(0)
    act(() => emitUserEventForTests('notify', { ...notice, seq: 9 }))
    expect(result.current?.[0].unread).toBe(1)
    await new Promise((r) => setTimeout(r, 400))
    expect(pending).toHaveLength(1)
    act(() => emitUserEventForTests('messages_gone', { ids: ['y'] }))
    await waitFor(() => expect(pending).toHaveLength(2))
    await act(async () => pending[1](one(0)))
    expect(result.current?.[0].unread).toBe(0)
  })

  it('does not let a list fetched before a rename undo it', async () => {
    const { load, pending } = loads()
    stop = followCommunities(load)
    const { result } = renderHook(() => useCommunityList())
    // The first load is still on its way when the rename arrives.
    act(() => emitUserEventForTests('community_renamed', { community_id: 'c1', name: 'New' }))
    await act(async () => pending[0](named('Old')))
    // Its answer may predate the rename: fetched again, not shown.
    expect(result.current).toBeUndefined()
    await waitFor(() => expect(pending).toHaveLength(2))
    await act(async () => pending[1](named('New')))
    expect(result.current?.[0].name).toBe('New')
  })

  it('repaints a community in its new colour, and no older list undoes it', async () => {
    const { load, pending } = loads()
    stop = followCommunities(load)
    const { result } = renderHook(() => useCommunityList())
    await act(async () => pending[0](named('Ekip')))
    act(() => emitUserEventForTests('community_restyled', { community_id: 'c1', color: 'mint' }))
    expect(result.current?.[0].color).toBe('mint')
    // A new picture (ADR 0159) comes the same way.
    act(() =>
      emitUserEventForTests('community_restyled', {
        community_id: 'c1',
        color: 'mint',
        picture: 9,
      }),
    )
    expect(result.current?.[0].picture).toBe(9)
    // A load that started before the change is fetched again, not shown.
    act(() => emitUserEventForTests('joined', {}))
    act(() => emitUserEventForTests('community_restyled', { community_id: 'c1', color: 'sky' }))
    await act(async () => pending[1](named('Ekip')))
    expect(result.current?.[0].color).toBe('sky')
    await waitFor(() => expect(pending).toHaveLength(3))
  })

  it('a community the user was removed from leaves at once, and no older list brings it back', async () => {
    const { load, pending } = loads()
    stop = followCommunities(load)
    const { result } = renderHook(() => useCommunityList())
    await act(async () => pending[0](named('Ekip')))
    act(() => emitUserEventForTests('joined', {}))
    act(() => dropCommunity('c1'))
    expect(result.current).toEqual([])
    // A load from before the removal is fetched again, not shown.
    await act(async () => pending[1](named('Ekip')))
    expect(result.current).toEqual([])
    await waitFor(() => expect(pending).toHaveLength(3))
    await act(async () => pending[2]([]))
    expect(result.current).toEqual([])
  })

  it('counts a message once, whoever tells of it first (ADR 0175)', async () => {
    const { load, pending } = loads()
    stop = followCommunities(load)
    const { result } = renderHook(() => useCommunityList())
    await act(async () =>
      pending[0]([{ ...named('Ekip')[0], unread: 2, unread_to: 9, mentions: 1, mentions_to: 9 }]),
    )
    const notify = (seq: number) =>
      act(() =>
        emitUserEventForTests('notify', {
          community_id: 'c1',
          channel_id: 't1',
          mentioned: true,
          seq,
        }),
      )
    const counts = () => [result.current?.[0].unread, result.current?.[0].mentions]
    notify(9)
    expect(counts()).toEqual([2, 1])
    notify(10)
    expect(counts()).toEqual([3, 2])
    // On screen, its view tells the sum; the same message adds nothing here.
    act(() => setCommunityUnread('c1', 4, 3))
    notify(11)
    expect(counts()).toEqual([4, 3])
    act(() => leftCommunity('c1'))
    notify(12)
    expect(counts()).toEqual([5, 4])
  })

  it('shows only the newest of overlapping loads', async () => {
    const { load, pending } = loads()
    stop = followCommunities(load)
    const { result } = renderHook(() => useCommunityList())
    act(() => emitUserEventForTests('joined', {}))
    await act(async () => pending[1](named('Newest')))
    await act(async () => pending[0](named('Older')))
    expect(result.current?.[0].name).toBe('Newest')
  })
})
