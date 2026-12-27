// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The pattern and colour people chose for their card and generated picture
 * (ADR 0160), by their id: "ring.mint", or null for the ones the id gives.
 * The server sends it next to people wherever it sends their picture's
 * version; every answer passes through here, so a list need not think of it.
 */
import { useSyncExternalStore } from 'react'

const looks = new Map<string, string | null>()
const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function rememberLooks(people: Iterable<{ id: string; look?: string | null }>) {
  let any = false
  for (const { id, look } of people) {
    if (look === undefined || (looks.get(id) ?? null) === look) continue
    looks.set(id, look)
    any = true
  }
  if (any) listeners.forEach((l) => l())
}

/** Finds the people in a server's answer (`id` or `user_id` beside `look`). */
export function looksIn(answer: unknown): { id: string; look: string | null }[] {
  const found: { id: string; look: string | null }[] = []
  const walk = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(walk)
    if (!value || typeof value !== 'object') return
    const person = value as { id?: unknown; user_id?: unknown; look?: unknown }
    const id = person.user_id ?? person.id
    if (typeof id === 'string' && (typeof person.look === 'string' || person.look === null))
      found.push({ id, look: person.look })
    Object.values(value).forEach(walk)
  }
  walk(answer)
  return found
}

export const lookOf = (id: string) => looks.get(id) ?? null

/** The look of someone, followed as it changes. */
export const useLook = (id: string) => useSyncExternalStore(subscribe, () => lookOf(id))

/** Tests: forget everything. */
export function forgetLooks() {
  looks.clear()
  listeners.forEach((l) => l())
}
