// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Message } from '../../api/messages'
import { useUserEvents } from '../../gateway/userLive'
import { LIVE_SLACK, MAX_LOADED, withoutNewest, withoutOldest } from '../messageHistory'
import { inSight, item } from './listView'
import type { LoadedHistory } from './useHistory'

/** Unread messages already on screen when the channel opens stay tinted this long. */
export const OPENING_TINT_MS = 3000
/** Once every new message has been seen, the "New" line stays this much longer. */
const NEW_LINE_LINGER_MS = 5000

/**
 * Where the reader is in the list, and what they have not seen (ADR 0010).
 *
 * Other people's messages never move the view.
 * New ones out of sight are announced by a strip that leads to the first of
 * them. The view moves only for the reader's own actions: opening the channel
 * and sending go to the end; loading older messages keeps the place.
 */
export function useReadersPlace({
  loaded,
  currentUserId,
  thread,
  replyTo,
  placeId,
}: {
  loaded: LoadedHistory
  currentUserId: string
  thread?: string
  replyTo: Message | null
  /** The channel or conversation read here; none for a thread. */
  placeId?: string
}) {
  const { kept, history, setHistory, setNewerArrived } = loaded
  const messages = history?.messages
  const listRef = useRef<HTMLOListElement>(null)
  // Opening the reply bar shortens the list: a reader at the end stays there.
  const keepAtEndRef = useRef(false)
  useLayoutEffect(() => {
    const el = listRef.current
    if (keepAtEndRef.current && el) el.scrollTop = el.scrollHeight
    keepAtEndRef.current = false
  }, [replyTo])
  // The list gets shorter for other reasons too (a watched stream openingRef
  // above, ADR 0026): a reader who was at the end stays at the end.
  const hasList = !!history?.messages.length
  useEffect(() => {
    const el = listRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let height = el.clientHeight
    const observer = new ResizeObserver(() => {
      const before = height
      height = el.clientHeight
      if (height < before && el.scrollHeight - el.scrollTop - before < 8)
        el.scrollTop = el.scrollHeight
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasList])
  const scrollToEndRef = useRef(false)
  // Counts the user's sends: the live copy of their own message often arrives
  // before the reply, so the last message may not change when the reply comes.
  const [sent, setSent] = useState(0)
  // Set by the first load: where the user had stopped reading (ADR 0010).
  const openingRef = useRef<{ readSeq: number | undefined } | null>(
    kept ? { readSeq: kept.readSeq } : null,
  )
  // More unread messages above the loaded page ("50+").
  const [moreUnreadAbove, setMoreUnreadAbove] = useState(false)
  // The read position last saved to the server.
  const savedSeqRef = useRef(kept?.readSeq ?? -1)
  // Messages from others waiting to be checked: did they land in sight?
  const incomingRef = useRef<string[]>([])
  // A message that stays in place while messages come or go around it
  // (loading older or newer ones, the far end let go; ADR 0061): its
  // distance from the top of the view.
  const anchorRef = useRef<{ id: string; top: number } | null>(null)
  function holdPlace(id: string | undefined) {
    const el = listRef.current
    const li = el && id ? item(el, id) : null
    anchorRef.current = el && li && id ? { id, top: li.offsetTop - el.scrollTop } : null
  }
  // Messages from others that arrived out of sight and have not been on screen
  // yet (tinted until they are), and the first of them (marked with a "New"
  // line; the strip takes the reader there).
  const [unseenIds, setUnseenIds] = useState<string[]>([])
  // Messages that came while the channel was open: they slide in (ADR 0068).
  const liveIdsRef = useRef(new Set<string>())
  const [firstUnseenId, setFirstUnseenId] = useState<string>()
  const firstId = messages?.[0]?.id
  const lastId = messages?.[messages.length - 1]?.id

  /**
   * Messages that have now been on screen are no longer unseen. Each one
   * counts only once it was actually visible; the "New" line stays where it is.
   */
  const markSeen = useCallback(() => {
    const el = listRef.current
    if (!el) return
    setUnseenIds((ids) => {
      const left = ids.filter((id) => !inSight(el, id))
      return left.length === ids.length ? ids : left
    })
  }, [])

  // Scrolling the list from code (when the channel opens) also fires scroll
  // events; until this time they are not the reader's and change nothing.
  const quietUntilRef = useRef(0)
  function onScroll() {
    if (performance.now() >= quietUntilRef.current) markSeen()
  }

  // Read on another device (ADR 0195): not new here either. What is on screen
  // stays as it is, it may be this app that said so.
  useUserEvents((event, payload) => {
    if (event !== 'channel_read' && event !== 'conversation_read') return
    const read = payload as { channel_id?: string; conversation_id?: string; seq: number }
    if (!placeId || (read.channel_id ?? read.conversation_id) !== placeId) return
    const el = listRef.current
    const done = new Set(messages?.filter((m) => m.seq <= read.seq).map((m) => m.id))
    setUnseenIds((ids) => {
      const left = ids.filter((id) => !done.has(id) || (el && !document.hidden && inSight(el, id)))
      return left.length === ids.length ? ids : left
    })
  })

  // How many unseen messages are out of sight: the "new messages" button is
  // only for those (ADR 0101). The ones on screen at opening stay tinted for
  // a moment but need no button.
  const [unseenOut, setUnseenOut] = useState(0)
  // Measured right after the list is drawn, before the button would show.
  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    const count = () => setUnseenOut(unseenIds.filter((id) => !inSight(el, id)).length)
    count()
    el.addEventListener('scroll', count, { passive: true })
    return () => el.removeEventListener('scroll', count)
  }, [unseenIds, messages])

  // When everything new has been seen, the "New" line goes after a while.
  const allSeen = unseenIds.length === 0
  useEffect(() => {
    if (!allSeen || !firstUnseenId) return
    const timer = window.setTimeout(() => setFirstUnseenId(undefined), NEW_LINE_LINGER_MS)
    return () => window.clearTimeout(timer)
  }, [allSeen, firstUnseenId])

  // "50+" only while something is still unseen.
  const moreAbove = moreUnreadAbove && unseenIds.length > 0

  /** Scrolls so the first message the reader has not seen is at the top. */
  function jumpToFirstUnseen() {
    const el = listRef.current
    const first = el && firstUnseenId ? item(el, firstUnseenId) : null
    if (el && first) el.scrollTop = first.offsetTop - el.offsetTop
    markSeen()
  }

  // Opening the channel: start at the first message after where the user
  // stopped reading; everything from there on counts as new.
  const hasMore = Boolean(history?.hasMore)
  const scrollToUnseenRef = useRef(false)
  useLayoutEffect(() => {
    const el = listRef.current
    if (!el || !openingRef.current || !messages) return
    const readSeq = openingRef.current.readSeq
    openingRef.current = null
    // A thread's first message is its subject, already read in the channel
    // (ADR 0076): only its replies can be new.
    const unread = messages.filter(
      (m) =>
        (readSeq === undefined || m.seq > readSeq) &&
        m.author?.id !== currentUserId &&
        m.id !== thread,
    )
    if (unread.length === 0) {
      el.scrollTop = el.scrollHeight
      return
    }
    const first = item(el, unread[0].id)
    el.scrollTop = first ? first.offsetTop - el.offsetTop : el.scrollHeight
    // Again once the "New" line is drawn: it is taller, and near the end it
    // would push the last unread messages out of sight.
    scrollToUnseenRef.current = true
    setUnseenIds(unread.map((m) => m.id))
    setFirstUnseenId(unread[0].id)
    setMoreUnreadAbove(hasMore && (readSeq === undefined || readSeq < messages[0].seq))
    // Those already on screen fade to normal after a moment, not at once.
    quietUntilRef.current = performance.now() + OPENING_TINT_MS
    window.setTimeout(markSeen, OPENING_TINT_MS)
  }, [messages, hasMore, currentUserId, markSeen, thread])

  useLayoutEffect(() => {
    const el = listRef.current
    if (!el || !scrollToUnseenRef.current || !firstUnseenId) return
    scrollToUnseenRef.current = false
    const first = item(el, firstUnseenId)
    if (first) el.scrollTop = first.offsetTop - el.offsetTop
  }, [firstUnseenId])

  const noneUnseen = unseenIds.length === 0
  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    const arrived = incomingRef.current
    incomingRef.current = []
    if (scrollToEndRef.current) {
      // The reader sent a message: they are up to date.
      scrollToEndRef.current = false
      el.scrollTop = el.scrollHeight
      setUnseenIds([])
      setFirstUnseenId(undefined)
      return
    }
    // Only messages that landed out of sight count as unseen (and all of them
    // while the page is in the background).
    const outOfSight = arrived.filter((id) => item(el, id) && (document.hidden || !inSight(el, id)))
    if (outOfSight.length > 0) {
      // A new batch after everything was seen moves the "New" line to it.
      if (noneUnseen) setFirstUnseenId(outOfSight[0])
      setUnseenIds((ids) => [...ids, ...outOfSight])
    }
  }, [lastId, noneUnseen, sent])

  useLayoutEffect(() => {
    const held = anchorRef.current
    const el = listRef.current
    if (!held || !el) return
    anchorRef.current = null
    const li = item(el, held.id)
    if (li) el.scrollTop = li.offsetTop - held.top
  }, [firstId, lastId])

  // At the present, a long stay in a busy channel lets the oldest messages go
  // (they load again with "Load older messages"); the view stays put.
  const atPresent = !history?.hasNewer
  useLayoutEffect(() => {
    if (!history || !atPresent) return
    const all = history.messages
    if (all.length <= MAX_LOADED + LIVE_SLACK) return
    // Only messages above the view go; the first one on screen holds the place.
    const el = listRef.current
    const first = el ? all.findIndex((m) => inSight(el, m.id)) : -1
    const fewer = withoutOldest(history, first < 0 ? all.length : first)
    if (fewer) {
      holdPlace(fewer.messages[0].id)
      return setHistory(fewer)
    }
    // None above to let go: they pile up below someone who is not following.
    const older = withoutNewest(history)
    if (!older) return
    setNewerArrived(true)
    setHistory(older)
  }, [history, atPresent, setHistory, setNewerArrived])

  // Messages no longer loaded (let go at the far end, or deleted) are not unseen.
  useEffect(() => {
    if (!messages) return
    const loadedIds = new Set(messages.map((m) => m.id))
    // The same list unless one went, so this draws again only then.
    // eslint-disable-next-line react/set-state-in-effect
    setUnseenIds((ids) => {
      const left = ids.filter((id) => loadedIds.has(id))
      return left.length === ids.length ? ids : left
    })
  }, [messages])

  /** Before the bar above the composer makes the list shorter: a reader at the
   * end stays there, so the message being answered stays in sight. */
  function replyBarOpens() {
    const el = listRef.current
    keepAtEndRef.current = !!el && el.scrollHeight - el.scrollTop - el.clientHeight < 8
  }

  /** Nothing here is new any more. */
  function nothingNew() {
    setUnseenIds([])
    setFirstUnseenId(undefined)
    setMoreUnreadAbove(false)
  }

  /** The user's own message is in the list: the view goes to the end with it. */
  function goToEndWithNext() {
    scrollToEndRef.current = true
    setSent((n) => n + 1)
  }

  return {
    listRef,
    openingRef,
    savedSeqRef,
    incomingRef,
    anchorRef,
    liveIdsRef,
    holdPlace,
    markSeen,
    onScroll,
    unseenIds,
    setUnseenIds,
    firstUnseenId,
    setFirstUnseenId,
    unseenOut,
    moreAbove,
    jumpToFirstUnseen,
    replyBarOpens,
    nothingNew,
    goToEndWithNext,
  }
}

export type ReadersPlace = ReturnType<typeof useReadersPlace>
