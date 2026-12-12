// SPDX-License-Identifier: AGPL-3.0-only

const PENDING = 'nosilence.pendingInvite'

/**
 * An invite opened while signed out (ADR 0077): kept for this tab, so it
 * still opens after signing in, creating an account or Google's round trip.
 */
export function rememberInvite(token: string) {
  try {
    sessionStorage.setItem(PENDING, token)
  } catch {
    // Storage blocked: the invite then opens only from the sign-in page.
  }
}

export function pendingInvite(): string | null {
  try {
    return sessionStorage.getItem(PENDING)
  } catch {
    return null
  }
}

/** The kept invite, once: it is forgotten as it is taken. */
export function takeInvite(): string | null {
  const token = pendingInvite()
  try {
    sessionStorage.removeItem(PENDING)
  } catch {
    // Nothing kept.
  }
  return token
}
