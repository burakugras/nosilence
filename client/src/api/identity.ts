// SPDX-License-Identifier: AGPL-3.0-only
import { request } from './http'

/** The account's public call identity key (Base64), or null before any device made one (ADR 0050). */
export const myIdentity = async () =>
  (await request<{ identity_key: string | null }>('/api/me/identity')).identity_key

/** Stores the identity key; `replace` starts over with a new one. Fails with 409 if one exists. */
export const saveIdentity = (identityKey: string, replace = false) =>
  request<void>('/api/me/identity', {
    method: 'POST',
    body: { identity_key: identityKey, replace },
  })

export type PairingStep = 'request' | 'answer' | 'reveal' | 'identity' | 'cancel'
export type PairingMessage = { pairing: string; step: PairingStep; data?: string | null }

/** Passes a pairing message to the user's other devices, through the server. */
export const sendPairing = (message: PairingMessage) =>
  request<void>('/api/me/pairing', { method: 'POST', body: message })
