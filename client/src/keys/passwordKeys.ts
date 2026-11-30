// SPDX-License-Identifier: AGPL-3.0-only
import { loadWasm } from '../e2ee/wasm'
import { fromBase64, toBase64 } from './base64'

/**
 * A password stretched with the account's salt (ADR 0029): the login key the
 * server checks in place of the password, and the vault key, which never
 * leaves the device. The server never sees the password itself.
 */
export async function passwordKeys(password: string, salt: string) {
  const wasm = await loadWasm()
  const out = wasm.derivePasswordKeys(password, fromBase64(salt))
  return { login: toBase64(out.slice(0, 32)), vaultKey: out.slice(32) }
}

/** A new random salt, Base64. */
export async function newSalt() {
  return toBase64((await loadWasm()).newSalt())
}
