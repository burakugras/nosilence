// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether GIFs move (ADR 0042): yes, unless the setting is off, the system
 * asks for less motion, or the window is in the background. A still GIF plays
 * while pointed at or focused.
 */
import { useSyncExternalStore } from 'react'

const KEY = 'nosilence.playGifs'
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

export function playGifsOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setPlayGifsOn(on: boolean) {
  try {
    if (on) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, 'off')
  } catch {
    // Private window: the choice lasts only this page.
  }
  notify()
}

const lessMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

const inFront = () => document.visibilityState !== 'hidden' && document.hasFocus()

/** The rule itself. */
export const gifsMove = (on: boolean, reduce: boolean, front: boolean) => on && !reduce && front

const snapshot = () => gifsMove(playGifsOn(), lessMotion(), inFront())

function subscribe(l: () => void) {
  listeners.add(l)
  const media =
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
  media?.addEventListener('change', l)
  window.addEventListener('focus', l)
  window.addEventListener('blur', l)
  document.addEventListener('visibilitychange', l)
  return () => {
    listeners.delete(l)
    media?.removeEventListener('change', l)
    window.removeEventListener('focus', l)
    window.removeEventListener('blur', l)
    document.removeEventListener('visibilitychange', l)
  }
}

export const useGifsMove = () => useSyncExternalStore(subscribe, snapshot)
export const usePlayGifsOn = () => useSyncExternalStore(subscribe, playGifsOn)
