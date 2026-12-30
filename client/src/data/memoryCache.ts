// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the user last saw on a screen, kept in memory so going back shows it
 * at once while the fresh copy loads (ADR 0080). Never written to disk: some
 * of it is decrypted messages. Signing out forgets everything, and leaving a
 * community or a group all that was kept of it (ADR 0192).
 */

/** The most screens kept; the least recently used goes first. */
export const KEPT = 60

/** `of`: the community it belongs to, where the key does not say so. */
type Entry = { value: unknown; of?: string }
const kept = new Map<string, Entry>()

// How often everything, and what was of each place, has been forgotten:
// an answer still on its way then must not be kept after it.
let wiped = 0
const left = new Map<string, number>()

/** The last value kept under `key`, if any. */
export function recall<T>(key: string): T | undefined {
  return kept.get(key)?.value as T | undefined
}

/** Keeps `value` under `key`, as the most recently used. */
export function keep<T>(key: string, value: T, of?: string) {
  kept.delete(key)
  kept.set(key, { value, of })
  if (kept.size > KEPT) kept.delete(kept.keys().next().value!)
}

/** Changes what is kept under `key`, without making it used. */
export function changeKept<T>(key: string, change: (value: T) => T) {
  const entry = kept.get(key)
  if (entry) entry.value = change(entry.value as T)
}

/** The keys of what is kept of a community or conversation: named in the key, or said. */
export const keptOf = (id: string) =>
  [...kept].filter(([key, e]) => e.of === id || key.split(':').includes(id)).map(([key]) => key)

export const keptKeys = () => [...kept.keys()]

export function forgetKeptKey(key: string) {
  kept.delete(key)
}

/** Forgets all that was kept of a place (the user is no longer in it). */
export function forgetKeptOf(of: string) {
  left.set(of, (left.get(of) ?? 0) + 1)
  for (const key of keptOf(of)) kept.delete(key)
}

/** Whether nothing of `of` has been forgotten since: asked before keeping a late answer. */
export function stillKept(of: string): () => boolean {
  const before = [wiped, left.get(of)]
  return () => wiped === before[0] && left.get(of) === before[1]
}

/** Forgets everything (signing out, tests). */
export function forgetKept() {
  wiped++
  left.clear()
  kept.clear()
}
