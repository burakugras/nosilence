// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { MessagePage } from '../../api/messages'
import { navigate } from '../../router'
import { withNewer, withOlder } from '../messageHistory'
import { item } from './listView'
import type { MessageApi } from './messageApi'
import type { LoadedHistory } from './useHistory'
import type { ReadersPlace } from './useReadersPlace'

/** How long a message pointed at stays lit (matches `reply-flash` in styles/replies-pins.css). */
const FLASH_MS = 2600

/** Moving through the history: to a message, to the present, further back or on. */
export function useJumps({
  api,
  channelId,
  focusId,
  loaded,
  place,
  setMessage,
}: {
  api: MessageApi
  channelId: string
  /** A message to scroll to once loaded (a search result, ADR 0025). */
  focusId?: string | null
  loaded: LoadedHistory
  place: ReadersPlace
  setMessage: (problem: string) => void
}) {
  const { t } = useTranslation()
  const { history, setHistory, historyNowRef, stillThere, setNewerArrived } = loaded
  const messages = history?.messages
  const { listRef, anchorRef, holdPlace, nothingNew } = place

  // A search result opened here: once the messages are in, scroll to it, then
  // take it out of the address (so opening the same result again works).
  const ready = messages !== undefined
  const focused = useRef<string | null>(null)
  useEffect(() => {
    if (!focusId) {
      focused.current = null
      return
    }
    if (!ready || focused.current === focusId) return
    focused.current = focusId
    void jumpTo(focusId).then(() => navigate(window.location.pathname, { replace: true }))
    // `jumpTo` reads the latest history through refs; only these start a jump.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, ready])

  /** Lights up a message in the list for a moment (ADR 0116: long enough to
   * find after looking away from the results); false if it is not there. */
  function flash(id: string) {
    const el = listRef.current && item(listRef.current, id)
    if (!el) return false
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    // Not a class: React writes a row's classes anew when it is no longer unseen.
    el.removeAttribute('data-lit')
    // Restart the animation even if it ran a moment ago.
    void el.offsetWidth
    el.setAttribute('data-lit', '')
    window.setTimeout(() => el.removeAttribute('data-lit'), FLASH_MS)
    return true
  }

  /** Shows a page in place of what is shown, starting fresh (nothing unseen). */
  function showPage(page: MessagePage) {
    anchorRef.current = null
    nothingNew()
    setNewerArrived(false)
    setHistory({
      messages: stillThere(page).messages,
      hasMore: page.has_more,
      hasNewer: !!page.has_newer,
    })
  }

  const nextFrame = () =>
    new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))

  /**
   * Scrolls to a message (an original, a pin, a search result) and lights it
   * up. One not in the list opens with its surroundings, however old it is.
   */
  async function jumpTo(id: string) {
    if (flash(id)) return
    try {
      showPage(await api.list(channelId, { around: id }))
      await nextFrame()
      if (!flash(id)) setMessage(t('communities.thatMessageCouldNotBe'))
    } catch {
      setMessage(t('communities.thatMessageCouldNotBe'))
    }
  }

  /**
   * Escape (keyboard shortcuts): everything here counts as read, the "new"
   * line goes, and the view goes to the end.
   */
  function markAllRead() {
    if (historyNowRef.current?.hasNewer) return void jumpToPresent()
    nothingNew()
    setNewerArrived(false)
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }

  /** The latest messages again, scrolled to the end. */
  async function jumpToPresent() {
    try {
      showPage(await api.list(channelId))
      await nextFrame()
      const el = listRef.current
      if (el) el.scrollTop = el.scrollHeight
    } catch {
      setMessage(t('communities.couldNotLoadMessages'))
    }
  }

  async function loadNewer() {
    if (!messages?.length) return
    try {
      const last = messages[messages.length - 1]
      // By its place, not its id: it may have been deleted meanwhile (ADR 0214).
      const page = await api.list(channelId, { after: String(last.seq) })
      holdPlace(last.id)
      setHistory((h) => withNewer(h, stillThere(page)))
      if (!page.has_newer) setNewerArrived(false)
    } catch {
      setMessage(t('communities.couldNotLoadNewerMessages'))
    }
  }

  async function loadOlder() {
    if (!messages?.length) return
    try {
      const page = await api.list(channelId, { before: String(messages[0].seq) })
      holdPlace(messages[0].id)
      setHistory((h) => withOlder(h, stillThere(page)))
    } catch {
      setMessage(t('communities.couldNotLoadOlderMessages'))
    }
  }

  return { jumpTo, jumpToPresent, markAllRead, loadNewer, loadOlder }
}
