// SPDX-License-Identifier: AGPL-3.0-only
/** Whether the keyboard shortcuts' help is open (ADR 0054). */
import { useSyncExternalStore } from 'react'

let open = false
const listeners = new Set<() => void>()

export function setShortcutsOpen(next: boolean) {
  if (open === next) return
  open = next
  listeners.forEach((l) => l())
}

export const toggleShortcuts = () => setShortcutsOpen(!open)

export const useShortcutsOpen = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => open,
  )
