// SPDX-License-Identifier: AGPL-3.0-only
import { request } from './http'

/** One key version sealed to the user, as the server keeps it (Base64). */
export type Envelope = {
  version: number
  sealed: string
  signature: string
  sealed_by: string | null
  /** The sealer's account public key, to check the signature. */
  sealer_public_key: string | null
}

/** What the user's app needs to read and write in a community (ADR 0030). */
export type CommunityKeyState = {
  /** The newest version, or null before the first. */
  version: number | null
  /** Someone left: the next message goes with a new version. */
  rotation_needed: boolean
  envelopes: Envelope[]
  /** Members with account keys: user id => public key (Base64). */
  members: Record<string, string>
  /** Members lacking versions the user holds. */
  pending: { user_id: string; public_key: string; versions: number[] }[]
}

export const communityKeyState = (communityId: string) =>
  request<CommunityKeyState>(`/api/communities/${communityId}/keys`)

/** A new version, sealed to every member: user id => sealed box and signature. */
export const createCommunityKey = (
  communityId: string,
  version: number,
  envelopes: Record<string, { sealed: string; signature: string }>,
) =>
  request<void>(`/api/communities/${communityId}/keys`, {
    method: 'POST',
    body: { version, envelopes },
  })

/** Versions for members who lack them. */
export const shareCommunityKeys = (
  communityId: string,
  envelopes: { user_id: string; version: number; sealed: string; signature: string }[],
) =>
  request<void>(`/api/communities/${communityId}/keys/share`, {
    method: 'POST',
    body: { envelopes },
  })
