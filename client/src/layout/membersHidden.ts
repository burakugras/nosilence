// SPDX-License-Identifier: AGPL-3.0-only
/** Whether the user put the members column away, on this device (ADR 0016). */
const KEY = 'nosilence.members-hidden'

export function readMembersHidden() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function keepMembersHidden(hidden: boolean) {
  try {
    localStorage.setItem(KEY, hidden ? '1' : '0')
  } catch {
    // Not kept: fine for this session.
  }
}
