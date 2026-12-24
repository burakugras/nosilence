// SPDX-License-Identifier: AGPL-3.0-only
/** Whether the help (ADR 0137) is open. */
import { useSyncExternalStore } from 'react'

let open = false
const listeners = new Set<() => void>()

export function setHelpOpen(next: boolean) {
  if (open === next) return
  open = next
  listeners.forEach((l) => l())
}

export const toggleHelp = () => setHelpOpen(!open)

export const useHelpOpen = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => open,
  )
