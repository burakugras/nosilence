// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether someone was signed in on this device when the app was last open
 * (ADR 0188): what to draw before the server has said who it is. Not who,
 * and never a reason to let anyone in.
 */
const KEY = 'nosilence.signed-in'

export function wasSignedIn() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function rememberSignedIn(signedIn: boolean) {
  try {
    if (signedIn) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // Not kept: the next start shows the sign-in page for a moment.
  }
}
