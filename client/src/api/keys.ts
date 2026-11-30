// SPDX-License-Identifier: AGPL-3.0-only
import { ApiError, request } from './http'

/** An account's public keys and its sealed vault, all Base64 (ADR 0029). */
export type StoredKeys = {
  public_key: string
  vault: string
  vault_salt: string
  /** What opens the vault: the account's password, or a message password. */
  vault_secret: 'password' | 'message_password'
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

export const saveMyKeys = async (keys: StoredKeys, replace = false) =>
  (
    await request<{ keys: StoredKeys }>('/api/me/keys', {
      method: 'PUT',
      body: { ...keys, replace },
    })
  ).keys
