// SPDX-License-Identifier: AGPL-3.0-only
import { request } from './http'

/** Where message keys belong: a community (ADR 0030) or a conversation (ADR 0031). */
export type Place = { kind: 'community' | 'conversation'; id: string }

const base = (place: Place) =>
  `/api/${place.kind === 'community' ? 'communities' : 'conversations'}/${place.id}/keys`

/** One key version sealed to the user, as the server keeps it (Base64). */
export type Envelope = {
  version: number
  sealed: string
  signature: string
  sealed_by: string | null
  /** The sealer's account public key, to check the signature. */
  sealer_public_key: string | null
}

/** What the user's app needs to read and write in a place. */
export type KeyState = {
  /** The newest version, or null before the first. */
  version: number | null
  /** Someone left: the next message goes with a new version. */
  rotation_needed: boolean
  envelopes: Envelope[]
  /** Members with account keys: user id => public key (Base64). */
  members: Record<string, string>
  /** Members lacking versions the user holds (versions without an escrow). */
  pending: { user_id: string; public_key: string; versions: number[] }[]
  /** Versions the user holds that are not sealed to the server's escrow yet. */
  missing_escrow?: number[]
}

export const keyState = (place: Place) => request<KeyState>(base(place))

/**
 * A new version, sealed to every member (user id => sealed box and signature)
 * and to the server's escrow (ADR 0032).
 */
export const createKey = (
  place: Place,
  version: number,
  envelopes: Record<string, { sealed: string; signature: string }>,
  escrow: string,
) => request<void>(base(place), { method: 'POST', body: { version, envelopes, escrow } })

/** A version made before the escrow, sealed to it (once). */
export const setEscrow = (place: Place, version: number, escrow: string) =>
  request<void>(`${base(place)}/escrow`, { method: 'POST', body: { version, escrow } })

/** Versions for members who lack them. */
export const shareKeys = (
  place: Place,
  envelopes: { user_id: string; version: number; sealed: string; signature: string }[],
) => request<void>(`${base(place)}/share`, { method: 'POST', body: { envelopes } })
