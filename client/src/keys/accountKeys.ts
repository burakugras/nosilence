// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The account's keys on this device (ADR 0029, 0032). Signing in with the
 * password opens the vault on the way. Any other device without keys (Google
 * sign-in, a cleared browser, a reset password) gets them from the server's
 * escrow, so nobody is ever asked for anything and nothing is lost. The
 * vault stays sealed with the current password: without the escrow it would
 * be what opens the keys (end-to-end encryption, ADR 0029).
 */
import { useSyncExternalStore } from 'react'
import type { User } from '../api/accounts'
import { escrowKey, myKeys, recoverKeys, saveMyKeys, type StoredKeys } from '../api/keys'
import { loadWasm } from '../e2ee/wasm'
import { fromBase64, toBase64 } from './base64'
import { forgetIdentity, identitySecret, settleIdentity } from './identity'
import { deviceStore, type KeyStore, type SavedKeys } from './keyStore'

export type KeysState = { status: 'checking' } | { status: 'ready' } | { status: 'failed' }

/**
 * The vault's first byte: its format. 1: the account secret; 2: the account
 * secret, then the call identity secret (ADR 0050), which only the vault
 * carries, never the escrow.
 */
const VAULT_ACCOUNT = 1
const VAULT_WITH_IDENTITY = 2

let state: KeysState = { status: 'checking' }
let current: (SavedKeys & { userId: string }) | undefined
/** The vault key and salt from the last password sign-in on this device. */
let signedInWith: { userId: string; vaultKey: Uint8Array; salt: string } | undefined
let store: KeyStore = deviceStore
/**
 * Which check is the latest: a slower earlier one (another account, a sign
 * out meanwhile) must not change what the screens show.
 */
let run = 0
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

/** What the key screen shows now (outside React). */
export const keysState = () => state

/** The signed-in account's keys on this device, once ready. */
export const accountKeys = () => current

const encoder = new TextEncoder()
const escrowContext = (userId: string) => encoder.encode(`nosilence account escrow v1|${userId}`)

/**
 * On this device too. A full disk does not lock the user out of what is open:
 * the next start gets the keys from the server again (ADR 0189).
 */
const save = (userId: string, keys: SavedKeys) =>
  store.put(userId, keys).catch(() => console.warn('the keys could not be kept on this device'))

async function keep(user: User, keys: SavedKeys, mine: number, fromVault?: Uint8Array) {
  if (mine !== run) return
  current = { userId: user.id, ...keys }
  await save(user.id, keys)
  if (mine !== run) return
  set({ status: 'ready' })
  // The screens go on; the identity settles behind them (ADR 0050).
  await settleIdentity(
    {
      userId: user.id,
      persist: async (identity) => {
        if (current?.userId !== user.id) return
        const { userId: _u, ...saved } = current
        current = { ...current, identity }
        await save(user.id, { ...saved, identity })
      },
      reseal: async () => {
        if (current?.userId !== user.id || signedInWith?.userId !== user.id) return
        await upload(user, current.secret, current.publicKey, true)
      },
    },
    keys.identity,
    fromVault,
  )
}

/** The password vault, when this device signed in with the password. */
async function vaultFor(user: User, secret: Uint8Array) {
  const s = signedInWith
  if (!s || s.userId !== user.id || s.salt !== user.key_salt) return {}
  const wasm = await loadWasm()
  const identity = identitySecret()
  const plain = identity
    ? Uint8Array.of(VAULT_WITH_IDENTITY, ...secret, ...identity)
    : Uint8Array.of(VAULT_ACCOUNT, ...secret)
  return {
    vault: toBase64(wasm.sealVault(s.vaultKey, plain)),
    vault_salt: s.salt,
    vault_secret: 'password' as const,
  }
}

/** Stores the account's keys: sealed to the escrow, and in a vault when there is a password. */
async function upload(user: User, secret: Uint8Array, publicKey: Uint8Array, replace: boolean) {
  const wasm = await loadWasm()
  const escrow = wasm.sealTo(fromBase64(await escrowKey()), secret, escrowContext(user.id))
  await saveMyKeys(
    {
      public_key: toBase64(publicKey),
      escrow: toBase64(escrow),
      ...(await vaultFor(user, secret)),
    },
    replace,
  )
}

/** New account keys, the first time. */
async function create(user: User, mine: number) {
  const wasm = await loadWasm()
  const secret = wasm.newAccountSecret()
  const publicKey = wasm.accountPublic(secret)
  await upload(user, secret, publicKey, false)
  await keep(user, { secret, publicKey }, mine)
}

/** Opens the vault with the vault key from signing in; null if it does not open. */
async function fromVault(stored: StoredKeys, vaultKey: Uint8Array) {
  if (!stored.vault) return null
  try {
    const plain = (await loadWasm()).openVault(vaultKey, fromBase64(stored.vault))
    if (plain[0] === VAULT_ACCOUNT) return { secret: plain.slice(1) }
    if (plain[0] === VAULT_WITH_IDENTITY && plain.length === 1 + 64 + 32)
      return { secret: plain.slice(1, 65), identity: plain.slice(65) }
    return null
  } catch {
    return null
  }
}

/**
 * The keys of an account that has them, on a device that does not: from the
 * vault when this device just signed in with the password that seals it,
 * else from the escrow. Then the server's copy is brought up to date: an
 * escrow if it had none, a vault sealed with the current password.
 */
async function open(user: User, stored: StoredKeys, mine: number, identity?: Uint8Array) {
  const s = signedInWith?.userId === user.id ? signedInWith : undefined
  const sameSalt = s && stored.vault_salt === s.salt
  const vault = sameSalt ? await fromVault(stored, s.vaultKey) : null
  let secret = vault?.secret ?? null
  if (!secret) {
    const recovered = await recoverKeys()
    secret = recovered ? fromBase64(recovered) : null
  }
  if (!secret) {
    // Made before the escrow and its vault cannot be opened: new keys. The
    // places' keys come back from the server's escrow (ADR 0032).
    const wasm = await loadWasm()
    const fresh = wasm.newAccountSecret()
    const freshPublic = wasm.accountPublic(fresh)
    await upload(user, fresh, freshPublic, true)
    return keep(user, { secret: fresh, publicKey: freshPublic }, mine)
  }
  const publicKey = fromBase64(stored.public_key)
  await keep(user, { secret, publicKey, ...(identity && { identity }) }, mine, vault?.identity)
  const vaultStale = !!s && !sameSalt
  if (!stored.has_escrow || vaultStale)
    await upload(user, secret, publicKey, true).catch(() => undefined)
}

const isBytes = (value: unknown, length: number): value is Uint8Array =>
  value instanceof Uint8Array && value.length === length

/**
 * What the device kept can be broken, and would open no message ever, while
 * the server has good keys (ADR 0201). The app does not wait for the
 * encryption module to tell: it opens, and starts over if they are no pair.
 */
async function replaceBroken(user: User, { secret, publicKey }: SavedKeys, mine: number) {
  const wasm = await loadWasm().catch(() => undefined)
  if (!wasm || mine !== run) return
  if (toBase64(wasm.accountPublic(secret)) === toBase64(publicKey)) return
  await fromServer(user, ++run, current?.identity)
}

/** The keys from the server, or new ones for an account that has none. */
async function fromServer(user: User, mine: number, identity?: Uint8Array) {
  if (mine === run) set({ status: 'checking' })
  try {
    const stored = await myKeys()
    if (!stored) await create(user, mine)
    else await open(user, stored, mine, identity)
  } catch {
    if (mine === run) set({ status: 'failed' })
  }
}

/** Makes sure this device has the account's keys; nothing is asked of the user. */
export async function checkKeys(user: User) {
  const mine = ++run
  set({ status: 'checking' })
  try {
    const saved = await store.get(user.id)
    const identity = isBytes(saved?.identity, 32) ? saved.identity : undefined
    if (saved && isBytes(saved.secret, 64) && saved.publicKey instanceof Uint8Array)
      await Promise.all([
        replaceBroken(user, saved, mine),
        keep(user, { ...saved, identity }, mine),
      ])
    else await fromServer(user, mine, identity)
  } catch {
    if (mine === run) set({ status: 'failed' })
  }
}

/** Right after signing in with a password: the vault key opens the keys on the way. */
export async function afterPasswordSignIn(user: User, vaultKey: Uint8Array, salt: string) {
  signedInWith = { userId: user.id, vaultKey, salt }
  await checkKeys(user)
}

/**
 * After a new password (ADR 0107): the vault is sealed again with the new
 * vault key, so the next password sign-in on another device opens it.
 * `user` carries the new salt.
 */
export async function afterPasswordChange(user: User, vaultKey: Uint8Array, salt: string) {
  signedInWith = { userId: user.id, vaultKey, salt }
  if (current?.userId !== user.id) return
  await upload(user, current.secret, current.publicKey, true)
}

/** Signing out: this device forgets the keys. */
export async function forgetKeys(userId: string) {
  run++
  current = undefined
  signedInWith = undefined
  forgetIdentity()
  set({ status: 'checking' })
  await store.remove(userId).catch(() => {})
}

/** Tests: keys in memory, and a fresh start. */
export function resetAccountKeysForTests(testStore: KeyStore) {
  store = testStore
  forgetIdentity()
  run++
  current = undefined
  signedInWith = undefined
  state = { status: 'checking' }
}
