// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The day it is (ADR 0195), for screens that say "today" or "yesterday" about
 * something: left open over midnight, they are drawn again then. One timer for
 * all of them, looked at again when the app is back in sight (a computer that
 * slept wakes up on another day).
 */
import { useSyncExternalStore } from 'react'
import { serverDate, serverNow } from './clock'

/** Never longer than this: the clock may be set, the zone may change. */
const LOOK_MS = 10 * 60_000

const listeners = new Set<() => void>()
let day = serverDate().toDateString()
let timer: ReturnType<typeof setTimeout> | undefined

function look() {
  const now = serverDate().toDateString()
  if (now !== day) {
    day = now
    listeners.forEach((l) => l())
  }
  clearTimeout(timer)
  if (listeners.size === 0) return
  const midnight = serverDate().setHours(24, 0, 0, 0)
  timer = setTimeout(look, Math.min(LOOK_MS, Math.max(250, midnight - serverNow() + 50)))
}

const onVisible = () => !document.hidden && look()

function subscribe(listener: () => void) {
  if (listeners.size === 0) document.addEventListener('visibilitychange', onVisible)
  listeners.add(listener)
  if (listeners.size === 1) look()
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    document.removeEventListener('visibilitychange', onVisible)
    clearTimeout(timer)
  }
}

/** Draws again when the day changes; the day, to compare with. */
export const useToday = () => useSyncExternalStore(subscribe, () => day)
