// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Away in a call (ADR 0134): after the chosen minutes without a sign of the
 * user (no speaking, no push-to-talk, no key, click, pointer or scroll in
 * the app), the microphone goes off and the others see "away". A sign of the
 * user ends "away" but leaves the microphone off: they turn it on again
 * themselves (the voice panel says what happened). Nobody is moved or
 * disconnected.
 */
import { useSyncExternalStore } from 'react'
import { backFromAway, getControls, goAway, onControlsChange, subscribeCall } from './callState'
import { getVoiceSettings } from './settings'

/** How often the time without a sign is checked. */
export const CHECK_MS = 15_000

let mutedForAway = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

/**
 * Watches the user while in a call, as `selfId`; returns what stops it.
 * `now` and the window are for tests.
 */
export function watchAway(selfId: string, target: Window = window, now = () => Date.now()) {
  let last = now()
  const sign = () => {
    last = now()
    backFromAway()
  }
  const events = ['keydown', 'pointerdown', 'pointermove', 'wheel', 'touchstart'] as const
  events.forEach((e) => target.addEventListener(e, sign, { passive: true }))
  const stopCall = subscribeCall((state) => {
    // With the microphone off, "speaking" is left from before it went off: it
    // took "away" back the moment it was set.
    if (state.talking || (state.speaking.includes(selfId) && !getControls().muted)) sign()
  })
  const stopControls = onControlsChange((c) => {
    // The user turned the microphone on (or changed it): the note goes.
    if (!c.away && !c.muted && mutedForAway) {
      mutedForAway = false
      notify()
    }
  })
  const timer = target.setInterval(() => {
    const minutes = getVoiceSettings().awayAfter
    if (!minutes || getControls().muted) return
    if (now() - last >= minutes * 60_000) {
      goAway()
      mutedForAway = true
      notify()
    }
  }, CHECK_MS)
  return () => {
    events.forEach((e) => target.removeEventListener(e, sign))
    stopCall()
    stopControls()
    target.clearInterval(timer)
    if (mutedForAway) {
      mutedForAway = false
      notify()
    }
  }
}

/** The note in the voice panel: put away once read. */
export function dismissAwayNote() {
  mutedForAway = false
  notify()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Whether the microphone is off because the user was away. */
export const useMutedForAway = () => useSyncExternalStore(subscribe, () => mutedForAway)
