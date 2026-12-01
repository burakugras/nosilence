// SPDX-License-Identifier: AGPL-3.0-only

/** What an older call gets once a newer one was made. */
export const STALE = Symbol('stale')

/**
 * Wraps a loader so that only the latest call's answer counts: earlier calls
 * resolve to `STALE` (and do not fail), whatever order the answers come in.
 */
export function latestOnly<A extends unknown[], T>(
  load: (...args: A) => Promise<T>,
): (...args: A) => Promise<T | typeof STALE> {
  let latest = 0
  return async (...args) => {
    const run = ++latest
    try {
      const value = await load(...args)
      return run === latest ? value : STALE
    } catch (error) {
      if (run !== latest) return STALE
      throw error
    }
  }
}
