// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef } from 'react'

/**
 * Escape closes a window while it is open, wherever the focus is: a click on
 * its empty parts takes the focus out of its field (ADR 0159). Nothing behind
 * the window hears the key.
 */
export function useEscape(close: () => void) {
  const latest = useRef(close)
  useEffect(() => {
    latest.current = close
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return
      e.preventDefault()
      e.stopPropagation()
      latest.current()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [])
}
