// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The second step of signing in (ADR 0058): the password or Google was right
 * and two-step verification is on. While it is pending the app shows only the
 * code form. After a password, the keys derived from it wait here too, so the
 * account's keys open once the code is accepted (ADR 0029).
 */
import { useSyncExternalStore } from 'react'
import type { TwoFactorTicket } from '../api/accounts'

export type PendingTwoFactor = TwoFactorTicket & {
  keys?: { vaultKey: Uint8Array; salt: string }
}

let pending: PendingTwoFactor | null = null
const listeners = new Set<() => void>()

export function setPendingTwoFactor(next: PendingTwoFactor | null) {
  pending = next
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const usePendingTwoFactor = () => useSyncExternalStore(subscribe, () => pending)
