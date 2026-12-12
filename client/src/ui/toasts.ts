// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Short notes after an action that changes nothing on screen where the user
 * looks (ADR 0070): "Saved", "Forwarded to 2 places". At most three at a time,
 * each gone after a few seconds.
 */
import { useSyncExternalStore } from 'react'

export type Toast = { id: number; text: string; kind: 'info' | 'error' }

const SHOWN_MS = 3500
const MAX = 3

let toasts: Toast[] = []
let next = 1
const listeners = new Set<() => void>()

function set(list: Toast[]) {
  toasts = list
  listeners.forEach((l) => l())
}

export function dismissToast(id: number) {
  set(toasts.filter((t) => t.id !== id))
}

/** Shows `text` for a moment. */
export function toast(text: string, kind: Toast['kind'] = 'info') {
  const id = next++
  set([...toasts.filter((t) => t.text !== text), { id, text, kind }].slice(-MAX))
  setTimeout(() => dismissToast(id), SHOWN_MS)
  return id
}

export const useToasts = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => toasts,
  )

/** Tests only. */
export const clearToastsForTests = () => set([])
