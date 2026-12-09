// SPDX-License-Identifier: AGPL-3.0-only
// A community's own sound effects (ADR 0052, part 2), as the server keeps them: sealed.
import { request } from './http'

export type WireSound = { id: string; ciphertext: string; key_version: number; url: string }

const base = (communityId: string) => `/api/communities/${communityId}/sounds`

export const listSounds = (communityId: string) =>
  request<{ sounds: WireSound[]; max: number }>(base(communityId))

export const createSoundUpload = (communityId: string, bytes: number) =>
  request<{ id: string; upload_url: string }>(base(communityId), {
    method: 'POST',
    body: { bytes },
  })

export const finishSound = (
  communityId: string,
  id: string,
  sealed: { ciphertext: string; key_version: number },
) => request<{ sound: WireSound }>(`${base(communityId)}/${id}`, { method: 'PUT', body: sealed })

export const deleteSound = (communityId: string, id: string) =>
  request<void>(`${base(communityId)}/${id}`, { method: 'DELETE' })
