// SPDX-License-Identifier: AGPL-3.0-only
import { request } from './http'

/** Two-step verification (ADR 0058). */
export type TwoFactorStatus = {
  enabled: boolean
  recovery_codes_left: number
  /** A request to turn it off (lost authenticator) waits until then (ADR 0062). */
  recovery_at: string | null
}

/** A new authenticator secret: typed in, or scanned from the QR code of `uri`. */
export type TwoFactorSetup = { secret: string; uri: string; setup: string }

export const twoFactorStatus = () => request<TwoFactorStatus>('/api/account/two-factor')

export const beginTwoFactorSetup = () =>
  request<TwoFactorSetup>('/api/account/two-factor/setup', { method: 'POST' })

/** Turns it on with the first code; the recovery codes come back once. */
export const enableTwoFactor = (setup: string, code: string) =>
  request<TwoFactorStatus & { recovery_codes: string[] }>('/api/account/two-factor', {
    method: 'POST',
    body: { setup, code },
  })

/** A signed-in device stops a waiting request to turn it off (ADR 0062). */
export const cancelTwoFactorRecovery = () =>
  request<TwoFactorStatus>('/api/account/two-factor/recovery/cancel', { method: 'POST' })

export const disableTwoFactor = (code: string) =>
  request<TwoFactorStatus>('/api/account/two-factor/disable', { method: 'POST', body: { code } })

export const newRecoveryCodes = (code: string) =>
  request<TwoFactorStatus & { recovery_codes: string[] }>(
    '/api/account/two-factor/recovery-codes',
    { method: 'POST', body: { code } },
  )

/** One signed-in device. */
export type Session = {
  id: string
  /** "Firefox on Windows", "Nosilence app on Windows"; null if unknown. */
  device: string | null
  signed_in_at: string
  last_seen_at: string | null
  /** The session of this device. */
  current: boolean
}

export const listSessions = async () =>
  (await request<{ sessions: Session[] }>('/api/account/sessions')).sessions

export const signOutSession = (id: string) =>
  request<void>(`/api/account/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' })

export const signOutOtherSessions = () =>
  request<{ signed_out: number }>('/api/account/sessions/sign-out-others', { method: 'POST' })
