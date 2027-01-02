// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useEffectEvent, useRef, useState } from 'react'

type Page<T> = { items: T[]; next: string | null }

/** No list goes on for longer than this in one go. */
const MOST = 20

/**
 * A list that comes in pages ("Load more"), and is asked for again when
 * something in it changed (`version`), as far as it had been loaded: a reader
 * three pages down stays there (ADR 0214). Another `page` (a filter) starts
 * with its first. An answer that comes after a newer question is let go.
 */
export function usePages<T, P extends Page<T>>({
  page,
  version,
  show,
  heard,
}: {
  /** Must stay the same function while it asks for the same list. */
  page: (before?: string) => Promise<P>
  version: unknown
  /** The items to show: all of them, or `more` to add at the end. */
  show: (items: T[], more: boolean) => void
  heard?: (first: P) => void
}) {
  const [next, setNext] = useState<string | null>(null)
  const [error, setError] = useState<unknown>()
  const [loadingMore, setLoadingMore] = useState(false)
  // How many pages are shown of which list, and which question is the latest.
  const asked = useRef({ page, pages: 1, turn: 0 })
  const shown = useEffectEvent((first: P, items: T[]) => {
    show(items, false)
    heard?.(first)
  })

  useEffect(() => {
    const now = asked.current
    if (now.page !== page) {
      now.page = page
      now.pages = 1
    }
    const turn = ++now.turn
    void (async () => {
      try {
        const first = await page()
        const items = [...first.items]
        let mark = first.next
        for (let i = 1; mark && i < Math.min(now.pages, MOST); i++) {
          const p = await page(mark)
          items.push(...p.items)
          mark = p.next
        }
        if (now.turn !== turn) return
        shown(first, items)
        setNext(mark)
        setError(undefined)
      } catch (e) {
        if (now.turn === turn) setError(e)
      }
    })()
    return () => {
      now.turn++
    }
  }, [page, version])

  async function more() {
    if (!next) return
    const now = asked.current
    const turn = now.turn
    now.pages++
    setLoadingMore(true)
    try {
      const p = await page(next)
      if (now.turn !== turn) return
      show(p.items, true)
      setNext(p.next)
    } catch (e) {
      if (now.turn !== turn) return
      now.pages--
      setError(e)
    } finally {
      setLoadingMore(false)
    }
  }

  return { next, error, setError, loadingMore, more }
}
