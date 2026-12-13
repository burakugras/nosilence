// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The skin tone the user picked for emoji that take one (ADR 0038): one choice
 * for all of them, kept on this device. 0 is the default yellow; 1-5 go from
 * light to dark.
 */
import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'nosilence.skinTone'
/** Word ids: the picker shows them as `ui.tone_<id>`. */
export const SKIN_TONES = [
  'default',
  'light',
  'mediumLight',
  'medium',
  'mediumDark',
  'dark',
] as const

function read(): number {
  try {
    const n = Number(localStorage.getItem(STORAGE_KEY))
    return Number.isInteger(n) && n >= 0 && n < SKIN_TONES.length ? n : 0
  } catch {
    return 0
  }
}

let current = read()
const listeners = new Set<() => void>()

export const getSkinTone = () => current

export function setSkinTone(tone: number) {
  current = tone
  try {
    localStorage.setItem(STORAGE_KEY, String(tone))
  } catch {
    // Storage refused: the choice holds until the app restarts.
  }
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useSkinTone = () => useSyncExternalStore(subscribe, getSkinTone)
