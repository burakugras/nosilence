// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, type RefObject } from 'react'

/**
 * Marks a scrolling box with where more of it continues out of sight:
 * `data-more="above"`, `"below"` or `"above below"` (ADR 0088). The CSS fades
 * that edge, so a row cut by the edge reads as "more this way", not as a
 * mistake. Set on the element itself, so scrolling renders nothing.
 */
export function useScrollEdges(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const box = ref.current
    if (!box) return
    const mark = () => {
      const above = box.scrollTop > 1
      const below = box.scrollTop + box.clientHeight < box.scrollHeight - 1
      const value = [above && 'above', below && 'below'].filter(Boolean).join(' ')
      if (value) box.dataset.more = value
      else delete box.dataset.more
    }
    mark()
    box.addEventListener('scroll', mark, { passive: true })
    // Rows come and go (people joining a voice channel), and the box resizes.
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(mark)
    resize?.observe(box)
    const rows = new MutationObserver(mark)
    rows.observe(box, { childList: true, subtree: true })
    return () => {
      box.removeEventListener('scroll', mark)
      resize?.disconnect()
      rows.disconnect()
    }
  }, [ref])
}
