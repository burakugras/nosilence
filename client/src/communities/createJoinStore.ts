// SPDX-License-Identifier: AGPL-3.0-only
/** Whether the "Create or join" window is open (ADR 0057). */
import { useSyncExternalStore } from 'react'

let open = false
const listeners = new Set<() => void>()

export function setCreateJoinOpen(next: boolean) {
  if (open === next) return
  open = next
  listeners.forEach((l) => l())
}

export const useCreateJoinOpen = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => open,
  )
