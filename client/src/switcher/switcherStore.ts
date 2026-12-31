// SPDX-License-Identifier: AGPL-3.0-only
/** Whether the quick switcher is open (ADR 0051). */
import { useSyncExternalStore } from 'react'

let open = false
const listeners = new Set<() => void>()

export function setSwitcherOpen(next: boolean) {
  if (open === next) return
  open = next
  listeners.forEach((l) => l())
}

export const useSwitcherOpen = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => open,
  )

/** Ctrl+K (Cmd+K on a Mac) anywhere opens it, or closes it again. */
export function isSwitcherKey(e: KeyboardEvent) {
  return (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key?.toLowerCase() === 'k'
}

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
// The same text as in the button's name, so the two match (WCAG 2.5.3).
export const SHORTCUT = isMac ? '⌘K' : 'Ctrl+K'

export const toggleSwitcher = () => setSwitcherOpen(!open)
