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

/** Public identity keys (Base64) of people who have one. */
export const identityKeysOf = async (ids: string[]) =>
  (
    await request<{ identity_keys: Record<string, string> }>(
      `/api/identity_keys?ids=${encodeURIComponent(ids.join(','))}`,
    )
  ).identity_keys

/** A record of whom the user verified: the key they saw, signed with their identity key. */
export type VerificationRecord = { user_id: string; identity_key: string; signature: string }

export const myVerifications = async () =>
  (await request<{ verifications: VerificationRecord[] }>('/api/me/verifications')).verifications

export const saveVerification = (record: VerificationRecord) =>
  request<void>(`/api/me/verifications/${record.user_id}`, {
    method: 'PUT',
    body: { identity_key: record.identity_key, signature: record.signature },
  })

export const removeVerification = (userId: string) =>
  request<void>(`/api/me/verifications/${userId}`, { method: 'DELETE' })

export type VerifyStep = 'request' | 'answer' | 'reveal' | 'done' | 'cancel'
export type VerifyMessage = { verification: string; step: VerifyStep; data?: string | null }
/** As it arrives from the other person. */
export type VerifyEvent = VerifyMessage & { from: string; from_name: string }

/** Passes a step of verifying each other to the other person's devices. */
export const sendVerify = (userId: string, message: VerifyMessage) =>
  request<void>(`/api/users/${userId}/verify`, { method: 'POST', body: message })
