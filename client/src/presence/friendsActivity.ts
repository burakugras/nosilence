// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/**
 * Friends' activity (ADR 0047): the voice channels friends are in, live from
 * the user's own topic. The server reads it from the communities the user
 * shares with them, so it says nothing their pages would not.
 */
import { useSyncExternalStore } from 'react'
import { onUserEvent } from '../gateway/userLive'

export type VoicePerson = { id: string; display_name: string; avatar?: number | null }

/** One voice channel a friend is in. */
export type FriendVoice = {
  community_id: string
  community_name: string
  channel_id: string
  channel_name: string
  /** The friend shares their screen there. */
  live: boolean
  /** Everyone in the channel. */
  people: VoicePerson[]
}

let activity = new Map<string, FriendVoice[]>()
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

/** Applies the user topic's `friends_activity` (all) and `friend_activity` (one friend). */
export function applyActivityEvent(event: string, payload: unknown) {
  if (event === 'friends_activity') {
    const all = (payload as { activity: Record<string, FriendVoice[]> }).activity
    activity = new Map(Object.entries(all).filter(([, voice]) => voice.length > 0))
    changed()
  }
  if (event === 'friend_activity') {
    const { user_id, voice } = payload as { user_id: string; voice: FriendVoice[] }
    activity = new Map(activity)
    if (voice.length > 0) activity.set(user_id, voice)
    else activity.delete(user_id)
    changed()
  }
}

onUserEvent(applyActivityEvent)

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Friend id → the voice channels they are in; friends missing are in none. */
export const useFriendsActivity = () => useSyncExternalStore(subscribe, () => activity)

/** A voice channel with friends in it, for the home page. */
export type ActiveChannel = Omit<FriendVoice, 'live'> & {
  /** The friends there, in name order. */
  friends: string[]
  /** Friends sharing their screen there. */
  live: string[]
}

/** The channels friends are in, one card each: the busiest first. */
export function activeChannels(all: Map<string, FriendVoice[]>): ActiveChannel[] {
  const byChannel = new Map<string, ActiveChannel>()
  for (const [friend, voice] of all) {
    for (const v of voice) {
      const card = byChannel.get(v.channel_id) ?? { ...v, friends: [], live: [] }
      // The latest list of who is there wins.
      byChannel.set(v.channel_id, {
        ...card,
        people: v.people,
        friends: [...card.friends, friend],
        live: v.live ? [...card.live, friend] : card.live,
      })
    }
  }
  const name = (c: ActiveChannel, id: string) =>
    c.people.find((p) => p.id === id)?.display_name ?? ''
  return [...byChannel.values()]
    .map((c) => ({
      ...c,
      friends: c.friends.sort((a, b) => name(c, a).localeCompare(name(c, b))),
    }))
    .sort(
      (a, b) =>
        b.friends.length - a.friends.length ||
        b.people.length - a.people.length ||
        a.channel_name.localeCompare(b.channel_name),
    )
}

/** "Deniz", "Deniz and Ali", "Deniz, Ali and Ece". */
export function namesText(names: string[]) {
  if (names.length <= 1) return names[0] ?? ''
  return t('presence.namesAnd', {
    names: names.slice(0, -1).join(', '),
    last: names[names.length - 1],
  })
}

/** Tests only. */
export function resetFriendsActivityForTests() {
  activity = new Map()
  changed()
}
