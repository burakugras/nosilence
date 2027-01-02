// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from 'react'
import type { Message } from '../../api/messages'
import { useUserEvents } from '../../gateway/userLive'
import { unreadThreads } from '../threads'
import type { LoadedHistory } from './useHistory'

/** What a channel needs for its threads (ADR 0040). */
export type ThreadsControl = {
  /** The thread open next to the channel, if any. */
  openId?: string
  onOpen: (root: Message) => void
  list: () => Promise<Message[]>
}

/**
 * Threads (ADR 0040): the channel's list of them, reloaded a moment after
 * something changes, and how many followed ones have unread replies.
 */
export function useThreadList(
  threads: ThreadsControl | undefined,
  followed: { id: string; following: boolean } | undefined,
  update: LoadedHistory['update'],
) {
  const [threadList, setThreadList] = useState<Message[] | 'error'>()
  const [threadsUnread, setThreadsUnread] = useState(0)
  const [threadsVersion, setThreadsVersion] = useState(0)
  const openThreadId = threads?.openId
  const openThread = useRef(openThreadId)
  useEffect(() => {
    openThread.current = openThreadId
  })
  const listThreads = useRef(threads?.list)
  useEffect(() => {
    listThreads.current = threads?.list
  })
  const hasThreads = !!threads
  useEffect(() => {
    if (!hasThreads || threadsVersion === 0) return
    let active = true
    const timer = window.setTimeout(() => {
      listThreads
        .current?.()
        .then((ts) => {
          if (!active) return
          setThreadList(ts)
          setThreadsUnread(unreadThreads(ts))
        })
        .catch(() => active && setThreadList('error'))
    }, 1500)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [hasThreads, threadsVersion])
  // Read on another device (ADR 0195); read here, it counts none already.
  const unreadHere = useRef(threadsUnread)
  useEffect(() => {
    unreadHere.current = threadsUnread
  })
  useUserEvents((event, payload) => {
    if (event === 'thread_read' && unreadHere.current > 0) setThreadsVersion((v) => v + 1)
    // Followed, or not any more, on another device (ADR 0215): as the server
    // has it, a thread followed from now on starts read.
    if (event === 'thread_followed') {
      const { thread_id, following } = payload as { thread_id: string; following: boolean }
      update((ms) =>
        ms.map((m) =>
          m.id === thread_id && m.thread && m.thread.following !== following
            ? { ...m, thread: { ...m.thread, following, unread: 0 } }
            : m,
        ),
      )
      setThreadsVersion((v) => v + 1)
    }
  })
  // A thread opened here is being read: its replies are not unread.
  useEffect(() => {
    if (!openThreadId) return
    update((ms) =>
      ms.map((m) =>
        m.id === openThreadId && m.thread?.unread
          ? { ...m, thread: { ...m.thread, unread: 0 } }
          : m,
      ),
    )
    // Both count as a change: the list is asked for again.
    // eslint-disable-next-line react/set-state-in-effect
    setThreadsVersion((v) => v + 1)
  }, [openThreadId, update])
  useEffect(() => {
    if (!followed) return
    update((ms) =>
      ms.map((m) =>
        m.id === followed.id && m.thread
          ? { ...m, thread: { ...m.thread, following: followed.following } }
          : m,
      ),
    )
    // Both count as a change: the list is asked for again.
    // eslint-disable-next-line react/set-state-in-effect
    setThreadsVersion((v) => v + 1)
  }, [followed, update])

  /** The list again, as its panel opens. */
  function reload() {
    // Not heard last time: that stays until there is an answer.
    setThreadList((was) => (was === 'error' ? was : undefined))
    threads
      ?.list()
      .then((ts) => {
        setThreadList(ts)
        setThreadsUnread(unreadThreads(ts))
      })
      .catch(() => setThreadList('error'))
  }
  // Something in a thread changed: the list is asked for again in a moment.
  const [changed] = useState(() => () => setThreadsVersion((v) => v + 1))
  return {
    list: threadList,
    unread: threadsUnread,
    setUnread: setThreadsUnread,
    openId: openThreadId,
    openNowRef: openThread,
    reload,
    changed,
  }
}
