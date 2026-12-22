// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the user last saw on a screen, kept in memory so going back shows it
 * at once while the fresh copy loads (ADR 0080). Never written to disk: some
 * of it is decrypted messages. Signing out forgets everything.
 */

/** The most screens kept; the least recently used goes first. */
export const KEPT = 60

const kept = new Map<string, unknown>()

/** The last value kept under `key`, if any. */
export function recall<T>(key: string): T | undefined {
  return kept.get(key) as T | undefined
}

/** Keeps `value` under `key`, as the most recently used. */
export function keep<T>(key: string, value: T) {
  kept.delete(key)
  kept.set(key, value)
  if (kept.size > KEPT) kept.delete(kept.keys().next().value!)
}

/** Forgets what was kept under `key` (a community the user is no longer in). */
export function forgetKeptKey(key: string) {
  kept.delete(key)
}

/** Forgets everything (signing out, tests). */
export function forgetKept() {
  kept.clear()
}
