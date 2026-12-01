// SPDX-License-Identifier: AGPL-3.0-only
import { ApiError, request } from './http'

/**
 * An account's keys as the server keeps them (Base64): the public keys, the
 * secret keys sealed to the server's escrow (ADR 0032), and, for accounts
 * with a password, a vault the password opens (ADR 0029).
 */
export type StoredKeys = {
  public_key: string
  /** Sealed to the escrow (only `true`/`false` comes back). */
  has_escrow?: boolean
  vault?: string | null
  vault_salt?: string | null
  vault_secret?: 'password' | null
}

/** What a device sends to store or replace the keys. */
export type KeysUpload = {
  public_key: string
  escrow: string
  vault?: string
  vault_salt?: string
  vault_secret?: 'password'
}

/** The salt to derive the login key with; every email gets one. */
export const loginSalt = async (email: string) =>
  (await request<{ key_salt: string }>('/api/session/salt', { method: 'POST', body: { email } }))
    .key_salt

/** The user's keys, or null before any device made them. */
export async function myKeys(): Promise<StoredKeys | null> {
  try {
    return (await request<{ keys: StoredKeys }>('/api/me/keys')).keys
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}

export const saveMyKeys = async (keys: KeysUpload, replace = false) =>
  (
    await request<{ keys: StoredKeys }>('/api/me/keys', {
      method: 'PUT',
      body: { ...keys, replace },
    })
  ).keys

/** The account's secret keys from the server's escrow (ADR 0032); null if it has none. */
export async function recoverKeys(): Promise<string | null> {
  try {
    return (await request<{ secret: string }>('/api/me/keys/recover', { method: 'POST' })).secret
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}

let escrow: Promise<string> | undefined

/** The server's escrow public key (Base64), which keys are sealed to. */
export function escrowKey(): Promise<string> {
  escrow ??= request<{ public_key: string }>('/api/keys/escrow').then((r) => r.public_key)
  escrow.catch(() => (escrow = undefined))
  return escrow
}
