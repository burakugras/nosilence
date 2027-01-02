// SPDX-License-Identifier: AGPL-3.0-only
import { useLayoutEffect, useRef, useState } from 'react'
import type { Message, MessagePage } from '../../api/messages'
import { recall } from '../../data/memoryCache'
import type { KeptMessages } from '../keptMessages'
import type { History } from '../messageHistory'

/**
 * The messages loaded here. A channel seen before shows its last messages at
 * once while the latest page loads (ADR 0080); not when it opens to show one
 * message (`fresh`).
 */
export function useHistory(keptKey: string, fresh: boolean) {
  const [kept] = useState(() => (fresh ? undefined : recall<KeptMessages>(keptKey)))
  const [history, setHistory] = useState<History | undefined>(
    kept && { messages: kept.messages, hasMore: kept.hasMore },
  )
  // The messages as they are now, for jumping to an original further back.
  const historyNowRef = useRef(history)
  // Set as the list is drawn, so a live event right after sees what is shown.
  useLayoutEffect(() => {
    historyNowRef.current = history
  })
  // Live messages that arrived while the latest page was on its way: the page
  // may have been read before they were stored, so they are added to it.
  const arrivedDuringLoadRef = useRef<Map<string, Message> | null>(null)
  // Deleted while open here: a page on its way then may still have them.
  const goneRef = useRef(new Set<string>())
  const [stillThere] = useState(
    () =>
      <P extends Pick<MessagePage, 'messages'>>(page: P): P =>
        goneRef.current.size === 0
          ? page
          : {
              ...page,
              messages: page.messages.filter(
                (m) => !goneRef.current.has(m.id) && !goneRef.current.has(m.author?.id ?? ''),
              ),
            },
  )
  // Something new arrived while an older part of the history was shown.
  const [newerArrived, setNewerArrived] = useState(false)
  const [update] = useState(
    () => (change: (messages: Message[]) => Message[]) =>
      setHistory((h) => h && { ...h, messages: change(h.messages) }),
  )
  return {
    kept,
    history,
    setHistory,
    historyNowRef,
    arrivedDuringLoadRef,
    goneRef,
    stillThere,
    newerArrived,
    setNewerArrived,
    update,
  }
}

export type LoadedHistory = ReturnType<typeof useHistory>
