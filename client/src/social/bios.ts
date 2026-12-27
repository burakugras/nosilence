// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What people say about themselves on their card (ADR 0160), kept while the
 * app runs so that it is there at once the next time a card opens.
 */
const bios = new Map<string, string | null>()
const listeners = new Set<() => void>()

export const watchBios = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const bioOf = (id: string) => bios.get(id) ?? null

export function rememberBio(id: string, bio: string | null) {
  if (bios.get(id) === bio) return
  bios.set(id, bio)
  listeners.forEach((l) => l())
}

/** Signing out, and tests. */
export function forgetBios() {
  bios.clear()
  listeners.forEach((l) => l())
}
