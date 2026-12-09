// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The account's call identity key on this device (ADR 0050). Its secret is
 * never sealed to the server's escrow: it comes from this device, from the
 * password vault, or from another of the user's devices by pairing. With it
 * the device signs its key in every call, so nobody the server made up can
 * pass as the user. Without it the device still joins calls, unconfirmed.
 */
import { useSyncExternalStore } from 'react'
import { ApiError } from '../api/http'
import { myIdentity, saveIdentity } from '../api/identity'
import { loadWasm } from '../e2ee/wasm'
import { onUserEvent } from '../gateway/userLive'
import { toBase64 } from './base64'

export type IdentityState = 'checking' | 'confirmed' | 'unconfirmed' | 'failed'

/** What the account keys give the identity: where to keep it. */
export type IdentityPort = {
  userId: string
  /** Keeps the secret on this device (or forgets it). */
  persist(secret: Uint8Array | undefined): Promise<void>
  /** Seals the password vault again, now with the identity, when this device can. */
  reseal(): Promise<void>
}

let state: IdentityState = 'checking'
let secret: Uint8Array | undefined
let port: IdentityPort | undefined
let run = 0
const listeners = new Set<() => void>()

const api = { myIdentity, saveIdentity }

/** Tests only: other calls to the server. */
export function setIdentityApiForTests(next: Partial<typeof api>) {
  Object.assign(api, next)
}

function set(next: IdentityState) {
  state = next
  listeners.forEach((l) => l())
}

export const useIdentity = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )

export const identityState = () => state

/** The signed-in account whose identity this is. */
export const identityUserId = () => port?.userId

/** Calls `listener` whenever the identity's state changes (outside React). */
export function onIdentityChange(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** The identity secret, when this device is confirmed. */
export const identitySecret = () => (state === 'confirmed' ? secret : undefined)

/** The public identity key (Base64) of a secret. */
export const publicOf = async (s: Uint8Array) => toBase64((await loadWasm()).identityPublic(s))

/** The key this device is starting over with, until the server took it. */
let starting: string | undefined

async function adopt(next: Uint8Array, mine: number, store: boolean) {
  if (mine !== run) return
  secret = next
  if (store) await port?.persist(next)
  if (mine === run) set('confirmed')
}

/**
 * Once the account keys are ready: this device's identity. `local` is what
 * the device kept, `fromVault` what the password vault held.
 */
export async function settleIdentity(
  next: IdentityPort,
  local?: Uint8Array,
  fromVault?: Uint8Array,
): Promise<void> {
  const mine = ++run
  port = next
  secret = undefined
  set('checking')
  try {
    const server = await api.myIdentity()
    if (server) {
      if (local && (await publicOf(local)) === server) return adopt(local, mine, false)
      if (fromVault && (await publicOf(fromVault)) === server) {
        await adopt(fromVault, mine, true)
        return
      }
      // The account has an identity this device does not: confirm it by pairing.
      if (local) await next.persist(undefined)
      if (mine === run) set('unconfirmed')
      return
    }
    // The first device with this account's identity.
    const fresh = local ?? fromVault ?? (await loadWasm()).newIdentitySecret()
    try {
      await api.saveIdentity(await publicOf(fresh))
    } catch (e) {
      // Another device was first: start again with its key on the server.
      if (e instanceof ApiError && e.status === 409) return settleIdentity(next, local, fromVault)
      throw e
    }
    await adopt(fresh, mine, true)
    await next.reseal().catch(() => undefined)
  } catch {
    if (mine === run) set('failed')
  }
}

/** A secret from another of the user's devices (pairing), once it matches the server's key. */
export async function acceptPairedIdentity(paired: Uint8Array): Promise<boolean> {
  const mine = run
  if ((await publicOf(paired)) !== (await api.myIdentity())) return false
  await adopt(paired, mine, true)
  await port?.reseal().catch(() => undefined)
  return true
}

/**
 * Starts over with a new identity. People who verified the user see that it
 * changed; the user's other devices become unconfirmed.
 */
export async function resetIdentity(): Promise<void> {
  const mine = run
  const fresh = (await loadWasm()).newIdentitySecret()
  const key = await publicOf(fresh)
  // The server tells all the user's devices, this one too, maybe before it answers.
  starting = key
  try {
    await api.saveIdentity(key, true)
  } finally {
    if (starting === key) starting = undefined
  }
  await adopt(fresh, mine, true)
  await port?.reseal().catch(() => undefined)
}

/** Signing out: this device forgets the identity (the account keys' store removes it). */
export function forgetIdentity() {
  run++
  port = undefined
  secret = undefined
  set('checking')
}

/** Another device started over: this one lets go of the old key. */
export async function applyIdentityEvent(event: string, payload: unknown) {
  const held = secret
  if (event !== 'identity_changed' || !held) return
  const key = (payload as { identity_key?: string }).identity_key
  if (key && (key === starting || (await publicOf(held)) === key)) return
  // This device took a new key meanwhile.
  if (secret !== held) return
  const mine = run
  secret = undefined
  await port?.persist(undefined)
  if (mine === run) set('unconfirmed')
}

onUserEvent((event, payload) => void applyIdentityEvent(event, payload))
