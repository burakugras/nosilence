// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How many reports wait in each community (ADR 0053), for its moderators:
 * fetched when they open the community, then kept up to date by the
 * `reports_changed` event on their own topic.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { openReportCount } from '../api/reports'
import { onUserEvent } from '../gateway/userLive'

const counts = new Map<string, number>()
const listeners = new Set<() => void>()

function set(communityId: string, open: number) {
  if (counts.get(communityId) === open) return
  counts.set(communityId, open)
  listeners.forEach((l) => l())
}

onUserEvent((event, payload) => {
  if (event !== 'reports_changed') return
  const { community_id, open } = payload as { community_id: string; open: number }
  set(community_id, open)
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The community's waiting reports; 0 for members, who cannot see them. */
export function useOpenReports(communityId: string, canModerate: boolean, load = openReportCount) {
  useEffect(() => {
    if (!canModerate) return
    let live = true
    load(communityId)
      .then((open) => live && set(communityId, open))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [communityId, canModerate, load])
  const open = useSyncExternalStore(subscribe, () => counts.get(communityId) ?? 0)
  return canModerate ? open : 0
}

/** Tests only. */
export function resetReportCountsForTests() {
  counts.clear()
}
