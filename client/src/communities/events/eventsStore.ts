// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The open community's scheduled events (ADR 0045): loaded when it opens,
 * again after a reconnect and whenever they change (`events_changed`).
 */
import { useCallback, useEffect, useState } from 'react'
import { keep, recall, stillKept } from '../../data/memoryCache'
import { listEvents, type CommunityEvent } from '../../api/events'
import type { CommunityLive } from '../../gateway/useCommunityLive'

const NONE: CommunityEvent[] = []

export function useCommunityEvents(
  communityId: string,
  live: Pick<CommunityLive, 'generation' | 'subscribe'>,
  load = listEvents,
) {
  // The last list seen for this community shows at once on a return, and the
  // fresh one replaces it (ADR 0080, 0088): no row arriving a moment later.
  const [loaded, setLoaded] = useState<{ id: string; list: CommunityEvent[] }>()
  const [failed, setFailed] = useState<string>()
  const known =
    loaded?.id === communityId ? loaded.list : recall<CommunityEvent[]>(`events:${communityId}`)

  const reload = useCallback(() => {
    let current = true
    const still = stillKept(communityId)
    load(communityId)
      .then((list) => {
        if (still()) keep(`events:${communityId}`, list)
        if (!current) return
        setLoaded({ id: communityId, list })
        setFailed(undefined)
      })
      .catch(() => current && setFailed(communityId))
    return () => {
      current = false
    }
  }, [communityId, load])

  const { generation, subscribe } = live
  useEffect(() => reload(), [reload, generation])
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'events_changed') reload()
      }),
    [subscribe, reload],
  )

  return {
    events: known ?? NONE,
    /** Not heard of yet, which is not "none" (ADR 0210). */
    missing: known
      ? undefined
      : failed === communityId
        ? ('failed' as const)
        : ('waiting' as const),
    reload,
  }
}
