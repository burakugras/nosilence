// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback } from 'react'
import { addStreamSlot } from './screenShare'

/**
 * Where a watched screen or a camera shows on this page (ADR 0103): put
 * under the page's header, so the header stays on top and the chat below.
 * `fallback`: the main column's own place, used when a page has none.
 */
export function StreamSlot({ fallback = false }: { fallback?: boolean }) {
  const ref = useCallback(
    (el: HTMLDivElement | null) => (el ? addStreamSlot(el, fallback) : undefined),
    [fallback],
  )
  return <div className="stream-slot" ref={ref} />
}
