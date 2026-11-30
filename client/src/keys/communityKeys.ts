// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A community's message keys on this device (ADR 0030). Each version is 32
 * random bytes made by a member's app and sealed to every member's account
 * key (ADR 0029); the server keeps only the sealed envelopes. From a version
 * the app derives an AES-GCM key for messages and an HMAC key for the blind
 * search index.
 *
 * The app also does the members' share of the work: it seals the versions it
 * holds to members who lack them (new members, or members who started over
 * with new account keys), and makes the next version when it sends the
 * first message after someone left.
 */
import {
  communityKeyState,
  createCommunityKey,
  shareCommunityKeys,
  type CommunityKeyState,
} from '../api/communityKeys'
import { ApiError } from '../api/http'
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
  communityId: string
  /** The newest version, null before the first. */
  version: number | null
  rotationNeeded: boolean
  keys: Map<number, VersionKey>
  /** Members with account keys: user id => public key. */
  members: Record<string, string>
}

const encoder = new TextEncoder()

/** What an envelope is bound to: its community, version and recipient. */
export const envelopeContext = (communityId: string, version: number, userId: string) =>
  encoder.encode(`nosilence community key v1|${communityId}|${version}|${userId}`)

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
  if (!mine) throw new ApiError('Your keys are not open on this device.', 0)
  return mine
}

/** Seals `raw` (version `version`) to `userId`'s account key, signed by this account. */
async function seal(
  communityId: string,
  version: number,
  raw: Uint8Array,
  userId: string,
  publicKey: string,
) {
  const wasm = await loadWasm()
  const context = envelopeContext(communityId, version, userId)
  const sealed = wasm.sealTo(fromBase64(publicKey), raw, context)
  const signature = wasm.sign(me().secret, signed(context, sealed))
  return { sealed: toBase64(sealed), signature: toBase64(signature) }
}

async function open(state: CommunityKeyState, communityId: string): Promise<Keyring> {
  const wasm = await loadWasm()
  const mine = me()
  const keys = new Map<number, VersionKey>()
  for (const e of state.envelopes) {
    const context = envelopeContext(communityId, e.version, mine.userId)
    const sealed = fromBase64(e.sealed)
    // Only envelopes a member signed: the server cannot slip in a key of its own.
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
    communityId,
    version: state.version,
    rotationNeeded: state.rotation_needed,
    keys,
    members: state.members,
  }
}

/** Seals the versions this device holds to members who lack them. */
async function sharePending(ring: Keyring, state: CommunityKeyState) {
  const envelopes = []
  for (const p of state.pending)
    for (const version of p.versions) {
      const key = ring.keys.get(version)
      if (key)
        envelopes.push({
          user_id: p.user_id,
          version,
          ...(await seal(ring.communityId, version, key.raw, p.user_id, p.public_key)),
        })
    }
  if (envelopes.length > 0) await shareCommunityKeys(ring.communityId, envelopes)
}

const rings = new Map<string, Promise<Keyring>>()

async function load(communityId: string) {
  const state = await communityKeyState(communityId)
  const ring = await open(state, communityId)
  // Others' share of the work happens in the background; reading goes on.
  void sharePending(ring, state).catch(() => undefined)
  return ring
}

/** The community's keys, loaded once and kept until something changes. */
export function keyring(communityId: string): Promise<Keyring> {
  let ring = rings.get(communityId)
  if (!ring) {
    ring = load(communityId)
    rings.set(communityId, ring)
    ring.catch(() => rings.delete(communityId))
  }
  return ring
}

/** Keys changed (a new version, keys given to the user, someone left): load again. */
export function refreshKeyring(communityId: string): Promise<Keyring> {
  rings.delete(communityId)
  return keyring(communityId)
}

/** A key version to open a message with, if this device holds it. */
export async function versionKey(communityId: string, version: number) {
  const ring = await keyring(communityId)
  return ring.keys.get(version) ?? (await refreshKeyring(communityId)).keys.get(version)
}

/** Thrown while the user waits for a member to give them the community's key. */
export class WaitingForKey extends ApiError {
  constructor() {
    super(
      "This community's key has not reached you yet: a member's app shares it when they are online.",
      0,
    )
  }
}

/**
 * The version to send with: the current one, or a new one this app makes
 * when there is none yet or someone left since.
 */
export async function sendingKey(
  communityId: string,
): Promise<{ version: number; key: VersionKey }> {
  let ring = await keyring(communityId)
  // Twice at most: a member who joined meanwhile makes the first attempt stale.
  for (let i = 0; i < 2 && (ring.version === null || ring.rotationNeeded); i++)
    ring = await rotate(ring)
  const key = ring.version === null ? undefined : ring.keys.get(ring.version)
  if (!key) throw new WaitingForKey()
  return { version: ring.version!, key }
}

/** Makes the next version and seals it to every member with account keys. */
async function rotate(ring: Keyring): Promise<Keyring> {
  const version = (ring.version ?? 0) + 1
  const raw = crypto.getRandomValues(new Uint8Array(32))
  const envelopes: Record<string, { sealed: string; signature: string }> = {}
  for (const [userId, publicKey] of Object.entries(ring.members))
    envelopes[userId] = await seal(ring.communityId, version, raw, userId, publicKey)
  try {
    await createCommunityKey(ring.communityId, version, envelopes)
  } catch (e) {
    // Another member's app made it first, or the members changed: take theirs.
    if (!(e instanceof ApiError && e.status === 409)) throw e
  }
  return refreshKeyring(ring.communityId)
}

/** Tests and signing out: forget every community's keys. */
export function forgetKeyrings() {
  rings.clear()
}
