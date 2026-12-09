// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whom the user verified (ADR 0050): for each person, the identity key they
 * saw when they compared emoji. The server keeps the records, each signed
 * with the user's identity key; this device trusts only those whose
 * signature holds, and only once it holds the identity itself.
 */
import { useSyncExternalStore } from 'react'
import {
  myVerifications,
  removeVerification,
  saveVerification,
  type VerificationRecord,
} from '../api/identity'
import { loadWasm } from '../e2ee/wasm'
import { onUserEvent } from '../gateway/userLive'
import { fromBase64, toBase64 } from './base64'
import { identitySecret, identityUserId, onIdentityChange } from './identity'

/** Person id → the identity key (Base64) the user verified. */
let verified: ReadonlyMap<string, string> = new Map()
let run = 0
const listeners = new Set<() => void>()

const api = { myVerifications, saveVerification, removeVerification }

/** Tests only: other calls to the server. */
export function setVerifiedApiForTests(next: Partial<typeof api>) {
  Object.assign(api, next)
}

function set(next: ReadonlyMap<string, string>) {
  verified = next
  listeners.forEach((l) => l())
}

export const useVerified = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => verified,
  )

export const verifiedNow = () => verified

/** What a record signs; the server checks the same bytes. */
function message(verifier: string, person: string, key: Uint8Array) {
  const prefix = new TextEncoder().encode(`nosilence verified v1|${verifier}|${person}|`)
  return Uint8Array.of(...prefix, ...key)
}

/** Loads the records again (on a confirmed device; none on the others). */
export async function loadVerified() {
  const mine = ++run
  const secret = identitySecret()
  const me = identityUserId()
  if (!secret || !me) return set(new Map())
  try {
    const [wasm, records] = await Promise.all([loadWasm(), api.myVerifications()])
    const myKey = wasm.identityPublic(secret)
    const good = records.filter((r) =>
      wasm.identityVerify(
        myKey,
        message(me, r.user_id, fromBase64(r.identity_key)),
        fromBase64(r.signature),
      ),
    )
    if (mine === run) set(new Map(good.map((r) => [r.user_id, r.identity_key])))
  } catch {
    // Kept as they were; the next change loads again.
  }
}

/** The user saw matching emoji with `person`, whose identity key is `key` (Base64). */
export async function recordVerified(person: string, key: string) {
  const secret = identitySecret()
  const me = identityUserId()
  if (!secret || !me) throw new Error('this device is not confirmed')
  const wasm = await loadWasm()
  const record: VerificationRecord = {
    user_id: person,
    identity_key: key,
    signature: toBase64(wasm.identitySign(secret, message(me, person, fromBase64(key)))),
  }
  await api.saveVerification(record)
  set(new Map(verified).set(person, key))
}

export async function forgetVerified(person: string) {
  await api.removeVerification(person)
  const next = new Map(verified)
  next.delete(person)
  set(next)
}

onIdentityChange(() => void loadVerified())
onUserEvent((event) => {
  if (event === 'verifications_changed') void loadVerified()
})
