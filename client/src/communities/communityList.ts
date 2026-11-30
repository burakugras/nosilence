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
import { onUserEvent } from '../gateway/userLive'

let list: CommunitySummary[] | undefined
let openChannel: string | undefined
const listeners = new Set<() => void>()

function set(next: CommunitySummary[] | undefined) {
  list = next
  listeners.forEach((l) => l())
}

export async function refreshCommunities(load = listCommunities) {
  try {
    set(await load())
  } catch {
    // Offline for a moment: keep what we have.
  }
}

/** The text channel on screen; its messages do not add to the badge. */
export function setOpenChannel(channelId: string | undefined) {
  openChannel = channelId
}

/** The text channel on screen, if any. */
export const openChannelId = () => openChannel

/** Unread and mention counts for one community, as the community view knows them best. */
export function setCommunityUnread(communityId: string, unread: number, mentions = 0) {
  if (!list) return
  const current = list.find((c) => c.id === communityId)
  if (current && (current.unread !== unread || (current.mentions ?? 0) !== mentions))
    set(list.map((c) => (c.id === communityId ? { ...c, unread, mentions } : c)))
}

/** While signed in: load, then count new messages. Returns a stop function. */
export function followCommunities(): () => void {
  void refreshCommunities()
  const stop = onUserEvent((event, payload) => {
    if (event === 'joined') return void refreshCommunities()
    if (event === 'community_renamed' && list) {
      const { community_id, name } = payload as { community_id: string; name: string }
      renameCallCommunity(community_id, name)
      return set(list.map((c) => (c.id === community_id ? { ...c, name } : c)))
    }
    if (event !== 'notify' || !list) return
    const notice = payload as MessageNotice
    if (notice.channel_id === openChannel) return
    if (!list.some((c) => c.id === notice.community_id)) return void refreshCommunities()
    set(
      list.map((c) =>
        c.id === notice.community_id
          ? {
              ...c,
              unread: Math.min(100, (c.unread ?? 0) + 1),
              mentions: Math.min(100, (c.mentions ?? 0) + (notice.mentioned ? 1 : 0)),
            }
          : c,
      ),
    )
  })
  return () => {
    stop()
    set(undefined)
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useCommunityList = () => useSyncExternalStore(subscribe, () => list)

/** Two letters for the rail: "Oyun Gecesi" -> "OG", "Ekip" -> "EK". */
export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters =
    words.length > 1
      ? [...words[0]][0] + [...words[1]][0]
      : [...(words[0] ?? '?')].slice(0, 2).join('')
  return letters.toLocaleUpperCase()
}
