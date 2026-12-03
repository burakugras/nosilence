// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The open community's scheduled events (ADR 0045): loaded when it opens,
 * again after a reconnect and whenever they change (`events_changed`).
 */
import { useCallback, useEffect, useState } from 'react'
import { listEvents, type CommunityEvent } from '../../api/events'
import type { CommunityLive } from '../../gateway/useCommunityLive'

export function useCommunityEvents(
  communityId: string,
  live: Pick<CommunityLive, 'generation' | 'subscribe'>,
  load = listEvents,
) {
  const [events, setEvents] = useState<CommunityEvent[]>([])

  const reload = useCallback(() => {
    let current = true
    load(communityId)
      .then((list) => current && setEvents(list))
      .catch(() => {})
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

  return { events, reload }
}
