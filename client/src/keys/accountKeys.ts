// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The account's keys on this device (ADR 0029). Signing in with a password
 * opens the vault on the way; a device that has no keys yet (Google sign-in,
 * a cleared browser, a reset password) asks for what opens it.
 */
import { useSyncExternalStore } from 'react'
import type { User } from '../api/accounts'
import { ApiError } from '../api/http'
import { myKeys, saveMyKeys, type StoredKeys } from '../api/keys'
import { loadWasm } from '../e2ee/wasm'
import { fromBase64, toBase64 } from './base64'
import { indexedDbStore, type KeyStore, type SavedKeys } from './keyStore'
import { newSalt, passwordKeys } from './passwordKeys'

export type KeysState =
  | { status: 'checking' }
  | { status: 'ready' }
  /** No keys yet and no password to make them with: the user sets a message password. */
  | { status: 'create' }
  /**
   * The vault is there but this device cannot open it yet. `previous`: it was
   * sealed with an earlier password (the password was reset since).
   */
  | { status: 'unlock'; secret: StoredKeys['vault_secret']; previous: boolean }
  | { status: 'failed' }

/** The vault's first byte: its format. */
const VAULT_FORMAT = 1

let state: KeysState = { status: 'checking' }
let current: (SavedKeys & { userId: string }) | undefined
/** The vault key from the last password sign-in, for starting over without asking again. */
let signedInWith: { userId: string; vaultKey: Uint8Array; salt: string } | undefined
let store: KeyStore = indexedDbStore
const listeners = new Set<() => void>()

function set(next: KeysState) {
  state = next
  listeners.forEach((l) => l())
}

export const useAccountKeys = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )

/** The signed-in account's keys on this device, once ready. */
export const accountKeys = () => current

async function keep(userId: string, keys: SavedKeys) {
  current = { userId, ...keys }
  await store.put(userId, keys)
  set({ status: 'ready' })
}

/** New account keys sealed with `vaultKey`; stored on the server, then kept here. */
async function create(
  user: User,
  vaultKey: Uint8Array,
  vaultSalt: string,
  secretKind: StoredKeys['vault_secret'],
  replace = false,
) {
  const wasm = await loadWasm()
  const secret = wasm.newAccountSecret()
  const publicKey = wasm.accountPublic(secret)
  await saveMyKeys(
    {
      public_key: toBase64(publicKey),
      vault: toBase64(wasm.sealVault(vaultKey, Uint8Array.of(VAULT_FORMAT, ...secret))),
      vault_salt: vaultSalt,
      vault_secret: secretKind,
    },
    replace,
  )
  await keep(user.id, { secret, publicKey })
}

/** Opens a vault with its key; false if the key is wrong. */
async function open(user: User, stored: StoredKeys, vaultKey: Uint8Array) {
  const wasm = await loadWasm()
  let plain: Uint8Array
  try {
    plain = wasm.openVault(vaultKey, fromBase64(stored.vault))
  } catch {
    return false
  }
  if (plain[0] !== VAULT_FORMAT) return false
  const secret = plain.slice(1)
  await keep(user.id, { secret, publicKey: fromBase64(stored.public_key) })
  return true
}

/** Decides what this device needs for `user`: nothing, a password, or new keys. */
export async function checkKeys(user: User) {
  set({ status: 'checking' })
  try {
    const saved = await store.get(user.id)
    if (saved) return void (await keep(user.id, saved))
    const stored = await myKeys()
    if (!stored)
      return set(
        user.key_salt
          ? { status: 'unlock', secret: 'password', previous: false }
          : { status: 'create' },
      )
    set({
      status: 'unlock',
      secret: stored.vault_secret,
      previous: stored.vault_secret === 'password' && stored.vault_salt !== user.key_salt,
    })
  } catch {
    set({ status: 'failed' })
  }
}

/**
 * Right after signing in with a password: makes the account's keys the first
 * time, or opens the vault. Anything else is left to `checkKeys`.
 */
export async function afterPasswordSignIn(user: User, vaultKey: Uint8Array, salt: string) {
  signedInWith = { userId: user.id, vaultKey, salt }
  try {
    if (await store.get(user.id)) return
    const stored = await myKeys()
    if (!stored) await create(user, vaultKey, salt, 'password')
    else if (stored.vault_secret === 'password' && stored.vault_salt === salt)
      await open(user, stored, vaultKey)
  } catch {
    // The key screen takes over.
  }
}

export class WrongSecret extends ApiError {
  constructor() {
    super('That password does not open your messages.', 0)
  }
}

/** Something only a fresh sign-in with the password can do. */
export class SignInAgain extends ApiError {
  constructor() {
    super('Sign out, then sign in again with your password.', 0)
  }
}

/**
 * Password accounts make or replace their keys only with the vault key of a
 * sign-in on this device: a typed password the server checked, so the new
 * vault is never sealed with a mistyped one.
 */
function fromSignIn(user: User) {
  if (!signedInWith || signedInWith.userId !== user.id || signedInWith.salt !== user.key_salt)
    throw new SignInAgain()
  return signedInWith.vaultKey
}

/** Opens the vault with what the user typed. */
export async function unlock(user: User, typed: string) {
  const stored = await myKeys()
  if (!stored) {
    // A password account without keys: made from its last sign-in.
    if (!user.key_salt) throw new ApiError('This account has no keys yet.', 0)
    return create(user, fromSignIn(user), user.key_salt, 'password')
  }
  const { vaultKey } = await passwordKeys(typed, stored.vault_salt)
  if (!(await open(user, stored, vaultKey))) throw new WrongSecret()
  // Opened with the password from before a reset: seal the same keys with the
  // current one, so no other device asks for the old password again.
  if (stored.vault_secret === 'password' && stored.vault_salt !== user.key_salt) {
    try {
      await reseal(stored, fromSignIn(user), user.key_salt!)
    } catch {
      // Not signed in with the password on this device: the next sign-in does it.
    }
  }
}

/** The account's keys, unchanged, in a vault sealed with another key. */
async function reseal(stored: StoredKeys, vaultKey: Uint8Array, vaultSalt: string) {
  const wasm = await loadWasm()
  const secret = accountKeys()!.secret
  await saveMyKeys(
    {
      public_key: stored.public_key,
      vault: toBase64(wasm.sealVault(vaultKey, Uint8Array.of(VAULT_FORMAT, ...secret))),
      vault_salt: vaultSalt,
      vault_secret: 'password',
    },
    true,
  )
}

/** A Google account's first keys, sealed with a message password it chose. */
export async function createWithMessagePassword(user: User, messagePassword: string) {
  const salt = await newSalt()
  const { vaultKey } = await passwordKeys(messagePassword, salt)
  await create(user, vaultKey, salt, 'message_password')
}

/**
 * New keys in place of ones nobody can open any more (the old password is
 * gone). Password accounts seal them with the password they just signed in
 * with; others with a new message password (`secret`). What was encrypted to
 * the old keys stays unreadable.
 */
export async function startOver(user: User, secret?: string) {
  if (user.key_salt) return create(user, fromSignIn(user), user.key_salt, 'password', true)
  if (!secret) throw new ApiError('Choose a message password.', 0)
  const salt = await newSalt()
  const { vaultKey } = await passwordKeys(secret, salt)
  await create(user, vaultKey, salt, 'message_password', true)
}

/** Signing out: this device forgets the keys. */
export async function forgetKeys(userId: string) {
  current = undefined
  signedInWith = undefined
  set({ status: 'checking' })
  await store.remove(userId).catch(() => {})
}

/** Tests: keys in memory, and a fresh start. */
export function resetAccountKeysForTests(testStore: KeyStore) {
  store = testStore
  current = undefined
  signedInWith = undefined
  state = { status: 'checking' }
}
