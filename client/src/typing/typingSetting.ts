// SPDX-License-Identifier: AGPL-3.0-only
/**
 * "Show others when I'm typing" (ADR 0022): on unless turned off, kept on this
 * device. Never sent while invisible, whatever this says.
 */
import { useSyncExternalStore } from 'react'
import { myStatusChoice } from '../presence/myProfile'

const KEY = 'nosilence.showTyping'
const listeners = new Set<() => void>()

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setShowTyping(on: boolean) {
  try {
    if (on) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, 'off')
  } catch {
    // Private window: the choice lasts only this page.
  }
  listeners.forEach((l) => l())
}

/** May a typing signal go out now? */
export const mayShowTyping = () => read() && myStatusChoice() !== 'invisible'

export const useShowTyping = () =>
  useSyncExternalStore((l) => {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, read)
