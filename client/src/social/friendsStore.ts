// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the app keeps from the user's friends list:
 *
 * - The people the user blocked (ADR 0019): left out of the user's @mention
 *   suggestions, and their mentions never highlight or count. Known only to
 *   the user; whoever blocked the user is never known here.
 * - How many friend requests wait for the user: counted on Home with unread
 *   direct messages, and on the Friends row.
 */
import { useSyncExternalStore } from 'react'
import { listFriends } from '../api/social'
import { onUserEvent } from '../gateway/userLive'

type State = { blocked: Set<string>; requests: number }

const empty: State = { blocked: new Set(), requests: 0 }
let state = empty
const listeners = new Set<() => void>()

function set(next: State) {
  state = next
  listeners.forEach((l) => l())
}

export async function reloadFriends(load = listFriends) {
  try {
    const list = await load()
    set({ blocked: new Set(list.blocked.map((p) => p.id)), requests: list.incoming.length })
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

/** Tests only. */
export const setBlockedForTests = (ids: string[]) => set({ ...state, blocked: new Set(ids) })
export const setFriendRequestsForTests = (requests: number) => set({ ...state, requests })
