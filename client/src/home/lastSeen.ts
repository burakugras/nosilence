// SPDX-License-Identifier: AGPL-3.0-only
/**
 * When the user last had the app in front (ADR 0056), kept on this device:
 * Catch up says how long they were away. Written when the app goes to the
 * background or closes; read once when the app starts.
 */
const KEY = 'nosilence.lastSeen'

let atStart: number | undefined

function read(): number | undefined {
  try {
    const value = Number(localStorage.getItem(KEY))
    return Number.isFinite(value) && value > 0 ? value : undefined
  } catch {
    return undefined
  }
}

function write() {
  try {
    localStorage.setItem(KEY, String(Date.now()))
  } catch {
    // Not kept: Catch up just does not say how long.
  }
}

/** Call once at start: remembers the last visit, then keeps it up to date. */
export function startLastSeen() {
  atStart = read()
  const away = () => {
    if (document.hidden) write()
  }
  document.addEventListener('visibilitychange', away)
  window.addEventListener('pagehide', write)
  return () => {
    document.removeEventListener('visibilitychange', away)
    window.removeEventListener('pagehide', write)
  }
}

/** How long the user was away before this start, if known. */
export const awayFor = (now = Date.now()) => (atStart ? now - atStart : undefined)
