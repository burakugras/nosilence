// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/**
 * The message keys of a place, a community (ADR 0030) or a conversation
 * (ADR 0031), on this device. Each version is 32 random bytes made by a
 * member's app and sealed to the server's escrow (ADR 0032); from there the
 * server seals it to each member's account key (ADR 0029) when their app asks
 * (ADR 0191). From a version the app derives an AES-GCM key for messages and an
 * HMAC key for the blind search index.
 *
 * The app also seals versions made before the escrow to it, gives them to
 * members who lack them, and makes the next version when it sends the first
 * message after someone left.
 */
import {
  createKey,
  keyState,
  setEscrow,
  shareKeys,
  type KeyState,
  type Place,
} from '../api/groupKeys'
import { escrowKey } from '../api/keys'
import { ApiError, isRefusal } from '../api/http'
import { loadWasm } from '../e2ee/wasm'
import { accountKeys } from './accountKeys'
import { fromBase64, toBase64 } from './base64'

export type VersionKey = {
  /** The version's 32 bytes, kept to seal it to members who lack it. */
  raw: Uint8Array
  message: CryptoKey
  search: CryptoKey
}

export type Keyring = {
  place: Place
  /** The newest version, null before the first. */
  version: number | null
  rotationNeeded: boolean
  keys: Map<number, VersionKey>
}

const encoder = new TextEncoder()

/** What an envelope is bound to: its place, version and recipient. */
export const envelopeContext = (place: Place, version: number, userId: string) =>
  encoder.encode(`nosilence ${place.kind} key v1|${place.id}|${version}|${userId}`)

/** What a version's escrow is bound to (ADR 0032). */
const escrowContext = (place: Place, version: number) =>
  encoder.encode(`nosilence ${place.kind} key escrow v1|${place.id}|${version}`)

/** `raw` sealed to the server's escrow. */
async function sealToEscrow(place: Place, version: number, raw: Uint8Array) {
  const wasm = await loadWasm()
  return toBase64(wasm.sealTo(fromBase64(await escrowKey()), raw, escrowContext(place, version)))
}

/** Versions made before the escrow, sealed to it once by an app that holds them. */
async function backfillEscrow(ring: Keyring, state: KeyState) {
  for (const version of state.missing_escrow ?? []) {
    const key = ring.keys.get(version)
    if (key) await setEscrow(ring.place, version, await sealToEscrow(ring.place, version, key.raw))
  }
}

/** One cache entry per place. */
const placeKey = (place: Place) => `${place.kind}:${place.id}`

const signed = (context: Uint8Array, sealed: Uint8Array) => {
  const out = new Uint8Array(context.length + sealed.length)
  out.set(context)
  out.set(sealed, context.length)
  return out
}

async function derive(raw: Uint8Array): Promise<VersionKey> {
  const base = await crypto.subtle.importKey('raw', raw as BufferSource, 'HKDF', false, [
    'deriveKey',
  ])
  const hkdf = (info: string) => ({
    name: 'HKDF',
    hash: 'SHA-256',
    salt: new Uint8Array(0),
    info: encoder.encode(info),
  })
  const [message, search] = await Promise.all([
    crypto.subtle.deriveKey(
      hkdf('nosilence messages v1'),
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    ),
    crypto.subtle.deriveKey(
      hkdf('nosilence search v1'),
      base,
      { name: 'HMAC', hash: 'SHA-256', length: 256 },
      false,
      ['sign'],
    ),
  ])
  return { raw, message, search }
}

function me() {
  const mine = accountKeys()
  if (!mine) throw new ApiError(t('keys.yourKeysAreNotOpen'), 0)
  return mine
}

/** Seals `raw` (version `version`) to `userId`'s account key, signed by this account. */
async function seal(
  place: Place,
  version: number,
  raw: Uint8Array,
  userId: string,
  publicKey: string,
) {
  const wasm = await loadWasm()
  const context = envelopeContext(place, version, userId)
  const sealed = wasm.sealTo(fromBase64(publicKey), raw, context)
  const signature = wasm.sign(me().secret, signed(context, sealed))
  return { sealed: toBase64(sealed), signature: toBase64(signature) }
}

async function open(state: KeyState, place: Place): Promise<Keyring> {
  const wasm = await loadWasm()
  const mine = me()
  const keys = new Map<number, VersionKey>()
  for (const e of state.envelopes) {
    const context = envelopeContext(place, e.version, mine.userId)
    const sealed = fromBase64(e.sealed)
    // Signed by the escrow, or by the member who gave it: nobody changed it on the way.
    if (
      !e.sealer_public_key ||
      !wasm.verify(
        fromBase64(e.sealer_public_key),
        signed(context, sealed),
        fromBase64(e.signature),
      )
    )
      continue
    try {
      keys.set(e.version, await derive(wasm.openSealed(mine.secret, sealed, context)))
    } catch {
      // Sealed to an account key this account no longer has: a member seals it again.
    }
  }
  return {
    place,
    version: state.version,
    rotationNeeded: state.rotation_needed,
    keys,
  }
}

/** Seals the versions this device holds to members who lack them. */
async function sharePending(ring: Keyring, state: KeyState) {
  const envelopes = []
  for (const p of state.pending)
    for (const version of p.versions) {
      const key = ring.keys.get(version)
      if (key)
        envelopes.push({
          user_id: p.user_id,
          version,
          ...(await seal(ring.place, version, key.raw, p.user_id, p.public_key)),
        })
    }
  if (envelopes.length > 0) await shareKeys(ring.place, envelopes)
}

const rings = new Map<string, Promise<Keyring>>()

/**
 * Places whose keys were asked for and did not come: the server could not be
 * reached, or the encryption module. Their messages are shown as waiting for a
 * key which nobody would bring, so they are asked for again until they are
 * here (ADR 0216).
 */
const unheard = new Map<
  string,
  { place: Place; tries: number; timer: ReturnType<typeof setTimeout> }
>()
/** By itself after this long, then every last one of these (ms). */
const AGAIN_MS = [3000, 8000, 20_000]
const cameLate = new Set<(place: Place) => void>()

/** Keys that could not be had before are here: what they open can be shown. */
export function onKeysCame(tell: (place: Place) => void): () => void {
  cameLate.add(tell)
  return () => {
    cameLate.delete(tell)
  }
}

function heard(place: Place) {
  const waiting = unheard.get(placeKey(place))
  if (!waiting) return
  clearTimeout(waiting.timer)
  unheard.delete(placeKey(place))
  cameLate.forEach((tell) => tell(place))
}

function notHeard(place: Place) {
  const key = placeKey(place)
  const before = unheard.get(key)
  clearTimeout(before?.timer)
  const tries = before?.tries ?? 0
  const timer = setTimeout(
    () => void keyring(place).catch(() => undefined),
    // Not every place, nor every app, at the same moment.
    AGAIN_MS[Math.min(tries, AGAIN_MS.length - 1)] * (0.8 + Math.random() * 0.4),
  )
  unheard.set(key, { place, tries: tries + 1, timer })
}

async function load(place: Place) {
  const state = await keyState(place)
  const ring = await open(state, place)
  // Others' share of the work happens in the background; reading goes on.
  void sharePending(ring, state).catch(() => undefined)
  void backfillEscrow(ring, state).catch(() => undefined)
  return ring
}

/** A place's keys, loaded once and kept until something changes. */
export function keyring(place: Place): Promise<Keyring> {
  const key = placeKey(place)
  let ring = rings.get(key)
  if (!ring) {
    ring = load(place)
    rings.set(key, ring)
    const mine = ring
    mine.then(
      // One that is no longer the latest says nothing.
      () => rings.get(key) === mine && heard(place),
      (e) => {
        if (rings.get(key) !== mine) return
        rings.delete(key)
        // Not a member any more: there is nothing to wait for.
        if (!isRefusal(e)) notHeard(place)
      },
    )
  }
  return ring
}

/** Keys changed (a new version, keys given to the user, someone left): load again. */
export function refreshKeyring(place: Place): Promise<Keyring> {
  rings.delete(placeKey(place))
  return keyring(place)
}

/** A key version to open a message with, if this device holds it. */
export async function versionKey(place: Place, version: number) {
  const ring = await keyring(place)
  return ring.keys.get(version) ?? (await refreshKeyring(place)).keys.get(version)
}

/** Thrown while the user waits for a member to give them the key. */
export class WaitingForKey extends ApiError {
  constructor() {
    super(t('keys.theKeyToTheseMessages'), 0)
  }
}

/**
 * The version to send with: the current one, or a new one this app makes
 * when there is none yet or someone left since.
 */
export async function sendingKey(place: Place): Promise<{ version: number; key: VersionKey }> {
  let ring = await keyring(place)
  // A new version when there is none, someone left, or nobody can give this
  // member the current one (made before the escrow, its holders' keys gone).
  // Twice at most: someone may leave while the first is made.
  const needsNew = (r: Keyring) => r.version === null || r.rotationNeeded || !r.keys.has(r.version)
  for (let i = 0; i < 2 && needsNew(ring); i++) ring = await rotate(ring)
  const key = ring.version === null ? undefined : ring.keys.get(ring.version)
  if (!key) throw new WaitingForKey()
  return { version: ring.version!, key }
}

/** Makes the next version; the server gives it to every member (ADR 0191). */
async function rotate(ring: Keyring): Promise<Keyring> {
  const version = (ring.version ?? 0) + 1
  const raw = crypto.getRandomValues(new Uint8Array(32))
  try {
    await createKey(ring.place, version, await sealToEscrow(ring.place, version, raw))
  } catch (e) {
    // Another member's app made it first: take theirs.
    if (!(e instanceof ApiError && e.status === 409)) throw e
  }
  return refreshKeyring(ring.place)
}

/** Tests and signing out: forget every place's keys. */
export function forgetKeyrings() {
  rings.clear()
  unheard.forEach(({ timer }) => clearTimeout(timer))
  unheard.clear()
}
