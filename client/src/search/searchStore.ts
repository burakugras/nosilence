// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The open search (ADR 0025): where it looks (a community, or the user's
 * conversations) and what for. Its results take the members column's place
 * while the user is in that community, or at home for conversations.
 */
import { useSyncExternalStore } from 'react'

export type SearchScope = { kind: 'community'; id: string } | { kind: 'conversations' }

export type OpenSearch = {
  scope: SearchScope
  query: string
  /** Changes on every search, even the same words again. */
  run: number
}

let current: OpenSearch | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

export function openSearch(scope: SearchScope, query: string) {
  current = { scope, query, run: (current?.run ?? 0) + 1 }
  notify()
}

export function closeSearch() {
  if (!current) return
  current = null
  notify()
}

export const sameScope = (a: SearchScope, b: SearchScope) =>
  a.kind === b.kind && (a.kind === 'conversations' || a.id === (b as { id: string }).id)

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const useSearch = () => useSyncExternalStore(subscribe, () => current)
