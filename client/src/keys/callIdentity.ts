// SPDX-License-Identifier: AGPL-3.0-only
/**
 * In a call (ADR 0050): for each person the user verified, whether every
 * device of theirs in the call proved the identity key the user verified.
 * People the user did not verify show nothing (Burak's choice 5A).
 */
import { useMemo } from 'react'
import { useCallState } from '../voice/callState'
import { fromBase64 } from './base64'
import { useVerified } from './verified'

/** `verified`: all their devices proved the key; `changed`: a different key; `unproven`: a device without a proof. */
export type CallVerdict = 'verified' | 'changed' | 'unproven'

const hex = (b64: string) =>
  Array.from(fromBase64(b64), (b) => b.toString(16).padStart(2, '0')).join('')

/** From the call's `account:key` list and the user's records. */
export function verdicts(
  identities: readonly string[],
  verified: ReadonlyMap<string, string>,
): Map<string, CallVerdict> {
  const leaves = new Map<string, string[]>()
  for (const entry of identities) {
    const at = entry.lastIndexOf(':')
    const account = entry.slice(0, at)
    leaves.set(account, [...(leaves.get(account) ?? []), entry.slice(at + 1)])
  }
  const out = new Map<string, CallVerdict>()
  for (const [account, proofs] of leaves) {
    const key = verified.get(account)
    if (!key) continue
    const expected = hex(key)
    if (proofs.every((p) => p === expected)) out.set(account, 'verified')
    else if (proofs.some((p) => p !== '' && p !== '!' && p !== expected))
      out.set(account, 'changed')
    else out.set(account, 'unproven')
  }
  return out
}

export function useCallVerdicts() {
  const { status } = useCallState()
  const verified = useVerified()
  const identities = status?.state === 'secured' ? status.identities : undefined
  return useMemo(() => verdicts(identities ?? [], verified), [identities, verified])
}
