// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

/**
 * Whether the app can reach the server right now (ADR 0101): the browser's
 * own online flag, and the live connection, once it has been up. A drop
 * shorter than `GRACE_MS` (the socket retries within a second) shows nothing.
 */

export const GRACE_MS = 1500

export type Lost = 'offline' | 'reconnecting'

let online = typeof navigator === 'undefined' ? true : navigator.onLine
// Undefined until the live connection first opens: before that nothing is lost.
let socketUp: boolean | undefined
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

/** The live connection opened (`true`) or closed / failed (`false`). */
export function noteSocket(up: boolean) {
  if (!up && socketUp === undefined) return
  if (socketUp === up) return
  socketUp = up
  notify()
}

/** The browser went offline or came back (also called from tests). */
export function noteOnline(value: boolean) {
  if (online === value) return
  online = value
  notify()
}

/** Forgets the live connection's state (signing out, tests). */
export function forgetConnection() {
  socketUp = undefined
  online = typeof navigator === 'undefined' ? true : navigator.onLine
  notify()
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => noteOnline(true))
  window.addEventListener('offline', () => noteOnline(false))
}

const current = (): Lost | undefined =>
  !online ? 'offline' : socketUp === false ? 'reconnecting' : undefined

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** What is lost, if anything, once it has lasted `GRACE_MS`; back at once. */
export function useConnectionLost(): Lost | undefined {
  const now = useSyncExternalStore(subscribe, current, current)
  const [shown, setShown] = useState<Lost>()
  // Already showing: a change (offline to reconnecting) shows at once.
  const showing = useRef(false)
  useEffect(() => {
    showing.current = shown !== undefined
  }, [shown])
  useEffect(() => {
    if (!now) return
    const timer = window.setTimeout(() => setShown(now), showing.current ? 0 : GRACE_MS)
    return () => window.clearTimeout(timer)
  }, [now])
  if (!now && shown) setShown(undefined)
  return now ? shown : undefined
}

/** Calls `back` each time the connection returns after being lost. */
export function useConnectionBack(back: () => void) {
  const now = useSyncExternalStore(subscribe, current, current)
  const before = useRef(now)
  const call = useRef(back)
  useEffect(() => {
    call.current = back
  })
  useEffect(() => {
    if (before.current && !now) call.current()
    before.current = now
  }, [now])
}
