// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef } from 'react'
import type { Message, MessagePage } from '../../api/messages'
import { forgetFiles } from '../../attachments/files'
import { keep, recall } from '../../data/memoryCache'
import { t } from '../../i18n'
import { KEPT_MESSAGES, type KeptMessages } from '../keptMessages'
import { merge, reconcile, reread, withReread } from '../messageHistory'
import type { MessageApi } from './messageApi'
import type { LoadedHistory } from './useHistory'
import type { ReadersPlace } from './useReadersPlace'

/** Loads the latest page, and keeps it for the next visit. */
export function useLatestPage({
  api,
  channelId,
  thread,
  currentUserId,
  keptKey,
  communityId,
  generation,
  backOnline,
  loaded,
  place,
  setThreadsUnread,
  setMessage,
}: {
  api: MessageApi
  channelId: string
  thread?: string
  currentUserId: string
  keptKey: string
  /** The community it is in, if any: what is kept goes with it (ADR 0192). */
  communityId?: string
  /** Both change when the latest page must be asked for again. */
  generation: number
  backOnline: number
  loaded: LoadedHistory
  place: ReadersPlace
  setThreadsUnread: (count: number) => void
  setMessage: (problem: string) => void
}) {
  const { kept, history, setHistory, historyNowRef, arrivedDuringLoadRef, stillThere } = loaded
  const { openingRef, savedSeqRef, setUnseenIds, setFirstUnseenId } = place
  const fromKept = useRef(kept !== undefined)

  // Latest page on open and after every reconnect.
  useEffect(() => {
    let active = true
    const arrived = new Map<string, Message>()
    arrivedDuringLoadRef.current = arrived
    api
      .list(channelId)
      .then((answer) => {
        if (!active) return
        const page = stillThere(answer)
        void readAgain(page)
        if (arrivedDuringLoadRef.current === arrived) arrivedDuringLoadRef.current = null
        const inPage = new Set(page.messages.map((m) => m.id))
        const missing = [...arrived.values()].filter((m) => !inPage.has(m.id))
        // Shown from memory: what others wrote since then is new (ADR 0080).
        if (fromKept.current && kept) {
          fromKept.current = false
          const since = Math.max(kept.messages.at(-1)?.seq ?? -1, savedSeqRef.current)
          const fresh = page.messages.filter(
            (m) => m.seq > since && m.author?.id !== currentUserId && m.id !== thread,
          )
          if (fresh.length > 0) {
            setUnseenIds((ids) => [...ids, ...fresh.map((m) => m.id)])
            setFirstUnseenId((id) => id ?? fresh[0].id)
          }
        }
        setHistory((current) => {
          // An older part of the history is shown: "Jump to present" brings the latest.
          if (current?.hasNewer) return current
          // Only the first load sets the starting point; reconnects keep the view.
          if (!current) {
            openingRef.current = { readSeq: page.read?.seq }
            savedSeqRef.current = page.read?.seq ?? -1
          }
          if (page.threads_unread !== undefined) setThreadsUnread(page.threads_unread)
          const next = reconcile(current, page)
          return missing.length > 0 ? { ...next, messages: merge(missing, next.messages) } : next
        })
      })
      // The module's t: a language change must not load the channel again.
      .catch(() => active && setMessage(t('communities.couldNotLoadMessages')))
    // What is shown from before this page (or all of it, when an older part
    // is): asked for again too, or what was deleted while we were away would
    // stay on the screen (ADR 0214).
    async function readAgain(page: MessagePage) {
      const before = historyNowRef.current
      const upTo = before?.hasNewer ? Infinity : (page.messages[0]?.seq ?? 0)
      const span = before?.messages.filter((m) => m.seq < upTo) ?? []
      if (span.length === 0) return
      const [first, last] = [span[0].seq, span[span.length - 1].seq]
      const found = await reread((after) => api.list(channelId, { after }), first, last).catch(
        () => undefined,
      )
      if (!active || !found) return
      const there = new Set(found.map((m) => m.id))
      forgetFiles(
        span.filter((m) => !there.has(m.id)).flatMap((m) => m.attachments?.map((f) => f.id) ?? []),
      )
      const now = stillThere({ messages: found }).messages
      setHistory((h) => h && withReread(h, now, first, last))
    }
    return () => {
      active = false
    }
  }, [
    api,
    channelId,
    generation,
    backOnline,
    kept,
    currentUserId,
    thread,
    setHistory,
    historyNowRef,
    arrivedDuringLoadRef,
    stillThere,
    openingRef,
    savedSeqRef,
    setUnseenIds,
    setFirstUnseenId,
    setThreadsUnread,
    setMessage,
  ])

  // The latest messages as they are now, for the next visit (ADR 0080). The
  // read position is the one saved when the channel closes.
  useEffect(() => {
    if (!history || history.hasNewer) return
    const tail = history.messages.slice(-KEPT_MESSAGES)
    keep<KeptMessages>(
      keptKey,
      {
        messages: tail,
        hasMore: history.hasMore || history.messages.length > tail.length,
        readSeq: savedSeqRef.current,
      },
      communityId,
    )
  }, [history, keptKey, communityId, savedSeqRef])
  useEffect(
    () => () => {
      const last = recall<KeptMessages>(keptKey)
      if (last) keep<KeptMessages>(keptKey, { ...last, readSeq: savedSeqRef.current }, communityId)
    },
    [keptKey, communityId, savedSeqRef],
  )
}
