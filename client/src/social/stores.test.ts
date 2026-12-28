// SPDX-License-Identifier: AGPL-3.0-only
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ConversationSummary } from '../api/conversations'
import type { FriendsList } from '../api/social'
import { conversationsNow, followConversations, refreshConversations } from './conversationsStore'
import { followFriends, reloadFriends, useFriendRequests } from './friendsStore'

const nobody: FriendsList = { friends: [], incoming: [], outgoing: [], blocked: [] }
vi.mock('../api/social', () => ({ listFriends: () => new Promise(() => undefined) }))
vi.mock('../api/conversations', () => ({ listConversations: () => new Promise(() => undefined) }))

/** An answer that comes when told to. */
function later<T>() {
  let answer!: (value: T) => void
  const promise = new Promise<T>((resolve) => (answer = resolve))
  return { load: () => promise, answer }
}

const asking = { ...nobody, incoming: [{ id: 'u3', display_name: 'Cem', username: 'cem' }] }
const talk = { id: 'd1' } as ConversationSummary

describe('loads answered in the other order', () => {
  afterEach(() => {
    followFriends()()
    followConversations()()
  })

  it('friends: the older answer does not take the newer one away', async () => {
    const { result } = renderHook(() => useFriendRequests())
    const [first, second] = [later<FriendsList>(), later<FriendsList>()]
    const both = [reloadFriends(first.load), reloadFriends(second.load)]
    await act(async () => {
      second.answer(asking)
      await both[1]
      first.answer(nobody)
      await both[0]
    })
    expect(result.current).toBe(1)
  })

  it('conversations: the same; and nothing comes after signing out', async () => {
    const [first, second, third] = [1, 2, 3].map(() => later<ConversationSummary[]>())
    const both = [refreshConversations(first.load), refreshConversations(second.load)]
    second.answer([talk])
    await both[1]
    first.answer([])
    await both[0]
    expect(conversationsNow()).toEqual([talk])

    const late = refreshConversations(third.load)
    followConversations()()
    third.answer([talk])
    await late
    expect(conversationsNow()).toBeUndefined()
  })
})
