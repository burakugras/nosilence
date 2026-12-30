// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useRef } from 'react'
import type { Message } from '../../api/messages'
import { inSight } from './listView'
import type { MessageApi } from './messageApi'
import { OPENING_TINT_MS, type ReadersPlace } from './useReadersPlace'

/** Wait this long after reading before saving the position (fewer requests). */
const SAVE_READ_MS = 800

/** Tells the server, and the channel list, how far the reader has read. */
export function useReadPosition({
  api,
  channelId,
  messages,
  place,
  onUnreadChange,
}: {
  api: MessageApi
  channelId: string
  messages: Message[] | undefined
  place: ReadersPlace
  onUnreadChange?: (count: number) => void
}) {
  const { listRef, openingRef, savedSeqRef, unseenIds, markSeen } = place
  // Save the read position: the newest message before the first one the reader
  // has not had on screen yet. Messages visible right now count as read even
  // while their tint still shows. Saved a moment after it was reached, and at
  // once when the channel is left or the page is hidden or closed.
  const pendingRead = useRef<Message>(undefined)
  const flushRead = useCallback(() => {
    const target = pendingRead.current
    pendingRead.current = undefined
    if (!target || target.seq <= savedSeqRef.current) return
    savedSeqRef.current = target.seq
    api.markRead(channelId, target.id).catch(() => undefined)
  }, [api, channelId, savedSeqRef])

  useEffect(() => {
    const el = listRef.current
    if (!messages?.length || openingRef.current) return
    const unseen = new Set(unseenIds)
    let target: Message | undefined
    for (const m of messages) {
      if (unseen.has(m.id) && !(el && !document.hidden && inSight(el, m.id))) break
      target = m
    }
    if (!target || target.seq <= savedSeqRef.current) return
    pendingRead.current = target
    const timer = window.setTimeout(flushRead, SAVE_READ_MS)
    return () => window.clearTimeout(timer)
  }, [messages, unseenIds, flushRead, listRef, openingRef, savedSeqRef])

  useEffect(() => {
    const onHide = () => {
      if (document.hidden) flushRead()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flushRead)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flushRead)
      // Leaving the channel (or the page): save what was read.
      flushRead()
    }
  }, [flushRead])

  // The channel list shows how many are still unread here.
  const unreadCount = unseenIds.length
  useEffect(() => {
    onUnreadChange?.(unreadCount)
  }, [unreadCount, onUnreadChange])

  // Coming back to a hidden tab: what is on screen now has been seen.
  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) window.setTimeout(markSeen, OPENING_TINT_MS)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [markSeen])
}
