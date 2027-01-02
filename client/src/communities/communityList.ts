// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The user's communities for the rail (ADR 0016), with unread and mention
 * counts (ADR 0018). New messages arrive on the user's own topic (`notify`);
 * the channel on screen does not count.
 */
import { renameCallCommunity } from '../voice/call'
import { useSyncExternalStore } from 'react'
import { listCommunities, type CommunitySummary } from '../api/communities'
import type { MessageNotice } from '../gateway/types'
import { forgetKeptOf } from '../data/memoryCache'
import { isNewer } from './counted'
import { onUserEvent } from '../gateway/userLive'

let list: CommunitySummary[] | undefined
let openChannel: string | undefined
const listeners = new Set<() => void>()

function set(next: CommunitySummary[] | undefined) {
  // No longer in one: nothing of it stays in memory (ADR 0192).
  if (next) for (const c of list ?? []) if (!next.some((n) => n.id === c.id)) forgetKeptOf(c.id)
  list = next
  listeners.forEach((l) => l())
}

// A list fetched while a live change arrived (a rename, a new message) may
// predate the change and would undo it, so such a list is fetched again; of
// overlapping fetches only the latest one counts.
let changes = 0
let latest = 0
let current: Promise<void> = Promise.resolve()

/** Loads the list; resolves once the newest load in progress has been applied. */
export function refreshCommunities(load = listCommunities, again = false): Promise<void> {
  const seq = ++latest
  const before = changes
  current = (async () => {
    try {
      const next = await load()
      if (seq !== latest) return await current
      if (changes !== before && !again) return await refreshCommunities(load, true)
      // The community on screen counts for itself, and tells only what changes.
      const here = list?.find((c) => c.id === onScreen)
      set(
        here
          ? next.map((c) =>
              c.id === onScreen ? { ...c, unread: here.unread, mentions: here.mentions } : c,
            )
          : next,
      )
    } catch {
      // Offline for a moment: keep what we have.
    }
  })()
  return current
}

/**
 * Takes a community off the list at once (the user was removed, or it was
 * deleted, ADR 0105); the next load agrees.
 */
export function dropCommunity(communityId: string) {
  if (list?.some((c) => c.id === communityId)) {
    changes++
    set(list.filter((c) => c.id !== communityId))
  }
}

/** The text channel on screen; its messages do not add to the badge. */
export function setOpenChannel(channelId: string | undefined) {
  openChannel = channelId
}

/** The text channel on screen, if any. */
export const openChannelId = () => openChannel

// The community on screen counts its own channels and tells the sum, so its
// messages are not added here as well (ADR 0175).
let onScreen: string | undefined

/** The community left the screen: its new messages are counted here again. */
export function leftCommunity(communityId: string) {
  if (onScreen === communityId) onScreen = undefined
}

/** Unread and mention counts for one community, as the community view knows them best. */
export function setCommunityUnread(communityId: string, unread: number, mentions = 0) {
  onScreen = communityId
  if (!list) return
  const current = list.find((c) => c.id === communityId)
  if (current && (current.unread !== unread || (current.mentions ?? 0) !== mentions))
    set(list.map((c) => (c.id === communityId ? { ...c, unread, mentions } : c)))
}

/** Read on another of the user's devices (ADR 0195), or here. */
export type ChannelRead = { community_id: string; channel_id: string; seq: number }

// Someone reading there says so every second or so: one load for several.
let readTimer: ReturnType<typeof setTimeout> | undefined
function readElsewhere({ community_id }: ChannelRead, load: typeof listCommunities) {
  if (community_id === onScreen) return
  const c = list?.find((c) => c.id === community_id)
  if (!c?.unread && !c?.mentions) return
  refreshInAMoment(load)
}

function refreshInAMoment(load: typeof listCommunities) {
  clearTimeout(readTimer)
  readTimer = setTimeout(() => void refreshCommunities(load), 300)
}

/** While signed in: load, then count new messages. Returns a stop function. */
export function followCommunities(load = listCommunities): () => void {
  void refreshCommunities(load)
  const stop = onUserEvent((event, payload) => {
    if (event === 'joined') return void refreshCommunities(load)
    if (event === 'channel_read') return readElsewhere(payload as ChannelRead, load)
    // One of those counted may be gone (ADR 0215); the community on screen sees to its own.
    if (event === 'messages_gone') {
      if (list?.some((c) => c.id !== onScreen && (c.unread || c.mentions))) refreshInAMoment(load)
      return
    }
    if (event === 'community_left')
      return dropCommunity((payload as { community_id: string }).community_id)
    if (event === 'community_renamed' || event === 'community_restyled' || event === 'notify')
      changes++
    if (event === 'community_renamed' && list) {
      const { community_id, name } = payload as { community_id: string; name: string }
      renameCallCommunity(community_id, name)
      return set(list.map((c) => (c.id === community_id ? { ...c, name } : c)))
    }
    if (event === 'community_restyled' && list) {
      const { community_id, ...style } = payload as {
        community_id: string
        color: string | null
        picture?: number | null
      }
      return set(list.map((c) => (c.id === community_id ? { ...c, ...style } : c)))
    }
    if (event !== 'notify' || !list) return
    const notice = payload as MessageNotice
    if (notice.channel_id === openChannel || notice.community_id === onScreen) return
    if (!list.some((c) => c.id === notice.community_id)) return void refreshCommunities(load)
    set(
      list.map((c) =>
        c.id === notice.community_id
          ? {
              ...c,
              // A thread's replies are not the channel's unread (ADR 0040).
              unread: Math.min(
                100,
                (c.unread ?? 0) + (!notice.thread_id && isNewer(notice.seq, c.unread_to) ? 1 : 0),
              ),
              mentions: Math.min(
                100,
                (c.mentions ?? 0) +
                  (notice.mentioned && isNewer(notice.seq, c.mentions_to) ? 1 : 0),
              ),
            }
          : c,
      ),
    )
  })
  return () => {
    stop()
    clearTimeout(readTimer)
    set(undefined)
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useCommunityList = () => useSyncExternalStore(subscribe, () => list)

/** The list as it is now, outside React (keyboard shortcuts). */
export const communitiesNow = () => list

/** Two letters for the rail: "Oyun Gecesi" -> "OG", "Ekip" -> "EK". */
export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters =
    words.length > 1
      ? [...words[0]][0] + [...words[1]][0]
      : [...(words[0] ?? '?')].slice(0, 2).join('')
  return letters.toLocaleUpperCase()
}
