// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What people say about themselves on their card (ADR 0160) and the
 * communities shared with them (ADR 0172), kept while the app runs so that
 * they are there at once the next time a card opens.
 */
const bios = new Map<string, string | null>()
const shared = new Map<string, string[]>()
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())

export const watchBios = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const bioOf = (id: string) => bios.get(id) ?? null
export const sharedWith = (id: string) => shared.get(id)

export function rememberBio(id: string, bio: string | null) {
  if (bios.get(id) === bio) return
  bios.set(id, bio)
  tell()
}

export function rememberShared(id: string, communities: string[]) {
  if (shared.get(id)?.join() === communities.join()) return
  shared.set(id, communities)
  tell()
}

/** Signing out, and tests. */
export function forgetBios() {
  bios.clear()
  shared.clear()
  tell()
}
