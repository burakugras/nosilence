// SPDX-License-Identifier: AGPL-3.0-only
//
// A tiny router: a handful of pages do not need a routing library.
import { useSyncExternalStore } from 'react'

const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('popstate', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('popstate', listener)
  }
}

const snapshot = () => window.location.pathname + window.location.search

export function navigate(to: string, { replace = false } = {}) {
  // A page put in another's place was come to from where that one was.
  const from = replace ? cameFrom() : snapshot()
  if (replace) window.history.replaceState({ from }, '', to)
  else window.history.pushState({ from }, '', to)
  listeners.forEach((l) => l())
}

/** The address the user was at before this one, if that was in the app. */
export const cameFrom = () => (window.history.state as { from?: string } | null)?.from

/** Calls `listener` on every move, also to the same address again. */
export const onNavigation = subscribe

/** Current path and query parameters; re-renders on navigation. */
export function useLocation() {
  const current = useSyncExternalStore(subscribe, snapshot)
  const url = new URL(current, window.location.origin)
  return { path: url.pathname, params: url.searchParams }
}
