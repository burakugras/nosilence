// SPDX-License-Identifier: AGPL-3.0-only
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { CommunitySummary } from '../api/communities'
import { emitUserEventForTests } from '../gateway/userLive'
import { dropCommunity, followCommunities, useCommunityList } from './communityList'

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
