// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The places the user went to last, on this device (ADR 0051): the quick
 * switcher shows them before anything is typed. Kept per account in local
 * storage; only addresses, never names or messages.
 */

const MAX = 10
const key = (userId: string) => `nosilence.recent-places.${userId}`

/** Addresses the switcher can offer: a community channel or a conversation. */
const PLACE = /^\/(c\/[0-9a-f-]{36}\/[0-9a-f-]{36}|messages\/[0-9a-f-]{36})$/

/** Most recent first. */
export function recentPlaces(userId: string): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key(userId)) ?? '[]')
    return Array.isArray(list) ? list.filter((p): p is string => typeof p === 'string') : []
  } catch {
    return []
  }
}

/** Notes a visit; other addresses are ignored. */
export function recordVisit(userId: string, path: string) {
  if (!PLACE.test(path)) return
  const list = [path, ...recentPlaces(userId).filter((p) => p !== path)].slice(0, MAX)
  try {
    localStorage.setItem(key(userId), JSON.stringify(list))
  } catch {
    // Storage full or off: the switcher just shows fewer recent places.
  }
}
