// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the app keeps from the user's friends list:
 *
 * - The people the user blocked (ADR 0019): left out of the user's @mention
 *   suggestions, and their mentions never highlight or count. Known only to
 *   the user; whoever blocked the user is never known here.
 * - How many friend requests wait for the user: counted on Home with unread
 *   direct messages, and on the Friends row.
 * - Who is a friend, or has a request open either way: what a person's card
 *   offers (ADR 0069).
 */
import { useSyncExternalStore } from 'react'
import { listFriends } from '../api/social'
import { onUserEvent } from '../gateway/userLive'

type Friendship = 'friend' | 'sent' | 'asked'
type State = { blocked: Set<string>; requests: number; friendships: Map<string, Friendship> }

const empty: State = { blocked: new Set(), requests: 0, friendships: new Map() }
let state = empty
const listeners = new Set<() => void>()

function set(next: State) {
  state = next
  listeners.forEach((l) => l())
}

// Two loads close together may be answered in the other order: an answer
// older than the one shown is left out.
let asked = 0
let shown = 0

export async function reloadFriends(load = listFriends) {
  const turn = ++asked
  try {
    const list = await load()
    if (turn < shown) return
    shown = turn
    set({
      blocked: new Set(list.blocked.map((p) => p.id)),
      requests: list.incoming.length,
      friendships: new Map([
        ...list.outgoing.map((p) => [p.id, 'sent'] as const),
        ...list.incoming.map((p) => [p.id, 'asked'] as const),
        ...list.friends.map((p) => [p.id, 'friend'] as const),
      ]),
    })
  } catch {
    // Offline for a moment: keep what we have.
  }
}

/** While signed in: load now and after friends, requests or blocks change. */
export function followFriends(): () => void {
  void reloadFriends()
  const stop = onUserEvent((event) => {
    if (event === 'joined' || event === 'friends_changed') void reloadFriends()
  })
  return () => {
    stop()
    // One still on its way belongs to who was signed in.
    shown = asked + 1
    asked = shown
    set(empty)
  }
}

export const isBlocked = (id: string | undefined) => !!id && state.blocked.has(id)

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const useBlocked = () => useSyncExternalStore(subscribe, () => state.blocked)

/** Friend requests waiting for the user's answer. */
export const useFriendRequests = () => useSyncExternalStore(subscribe, () => state.requests)

/** The user and `id`: friends, a request the user sent, one they got, or none. */
export const useFriendship = (id: string): Friendship | undefined =>
  useSyncExternalStore(subscribe, () => state.friendships.get(id))

/** Tests only. */
export const setBlockedForTests = (ids: string[]) => set({ ...state, blocked: new Set(ids) })
export const setFriendRequestsForTests = (requests: number) => set({ ...state, requests })
export const setFriendshipsForTests = (entries: [string, Friendship][]) =>
  set({ ...state, friendships: new Map(entries) })
