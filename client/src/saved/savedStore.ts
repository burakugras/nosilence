// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Saved messages (ADR 0043): which ones the user saved, to mark them in the
 * lists, and whether the saved panel is open. The set follows the user's
 * other devices through `saved_changed`.
 */
import { useSyncExternalStore } from 'react'
import { listSavedIds, setSaved, type SavedKind } from '../api/saved'
import { atOnce } from '../data/atOnce'
import { onUserEvent } from '../gateway/userLive'

let saved = new Set<string>()
let open = false
/** Changes whenever the saved messages change, for the open panel to reload. */
let version = 0
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

const keyOf = (kind: SavedKind, id: string) => `${kind}:${id}`

export async function reloadSaved(load = listSavedIds) {
  try {
    const list = await load()
    saved = new Set(list.map((s) => keyOf(s.kind, s.id)))
    version++
    notify()
  } catch {
    // Offline for a moment: keep what we have.
  }
}

/** While signed in: load now and whenever another device changes them. */
export function followSaved(): () => void {
  void reloadSaved()
  const stop = onUserEvent((event) => {
    if (event === 'joined' || event === 'saved_changed') void reloadSaved()
  })
  return () => {
    stop()
    saved = new Set()
    open = false
    notify()
  }
}

/** Saves or lets go of a message; shown at once, put back if the server refuses. */
export async function toggleSaved(kind: SavedKind, id: string, save: boolean, send = setSaved) {
  const key = keyOf(kind, id)
  await atOnce(`saved:${key}`, {
    from: saved.has(key),
    to: save,
    // Only this one: others may be saved meanwhile.
    show: (on) => {
      saved = new Set(saved)
      if (on) saved.add(key)
      else saved.delete(key)
      version++
      notify()
    },
    save: () => send(kind, id, save),
  })
}

export const isSaved = (kind: SavedKind, id: string) => saved.has(keyOf(kind, id))

export function setSavedOpen(next: boolean) {
  if (open === next) return
  open = next
  notify()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Re-renders when the saved messages change; `isSaved` then answers. */
export const useSavedVersion = () => useSyncExternalStore(subscribe, () => version)
export const useSavedOpen = () => useSyncExternalStore(subscribe, () => open)
