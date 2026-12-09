// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Moving between the open community's channels (ADR 0054): Alt+↑/↓ through
 * them in the order the list shows, Alt+Shift+↑/↓ to the next one with
 * something unread; with none left here, to the next community that has.
 */
import { useEffect, useRef } from 'react'
import { groups } from '../communities/channelLayout'
import { communitiesNow } from '../communities/communityList'
import type { CommunityView } from '../communities/communityContext'
import { navigate } from '../router'
import { KEYS, modalOpen, pressed } from './keys'
import { nextUnread, stepThrough, type Step } from './navigation'

export function useChannelShortcuts(view: CommunityView) {
  const now = useRef(view)
  useEffect(() => {
    now.current = view
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      const step: Step | 0 = pressed(e, KEYS.nextChannel)
        ? 1
        : pressed(e, KEYS.previousChannel)
          ? -1
          : 0
      const unreadStep: Step | 0 = pressed(e, KEYS.nextUnread)
        ? 1
        : pressed(e, KEYS.previousUnread)
          ? -1
          : 0
      if ((!step && !unreadStep) || modalOpen()) return
      e.preventDefault()
      const { community, categories, channels, unread, openChannelId } = now.current
      const ids = groups(categories, channels).flatMap((g) => g.channels.map((c) => c.id))
      const go = (id: string | undefined) => id && navigate(`/c/${community.id}/${id}`)
      if (step) return go(stepThrough(ids, openChannelId, step))
      const here = nextUnread(ids, openChannelId, (id) => (unread[id] ?? 0) > 0, unreadStep as Step)
      if (here) return go(here)
      const others = (communitiesNow() ?? []).map((c) => c.id)
      const there = nextUnread(
        others,
        community.id,
        (id) => (communitiesNow()?.find((c) => c.id === id)?.unread ?? 0) > 0,
        unreadStep as Step,
      )
      if (there) navigate(`/c/${there}`)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
}
