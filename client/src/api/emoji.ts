// SPDX-License-Identifier: AGPL-3.0-only
// A community's own emoji (ADR 0038), as the server keeps them: sealed.
import { request } from './http'

export type WireEmoji = { id: string; ciphertext: string; key_version: number; url: string }

const base = (communityId: string) => `/api/communities/${communityId}/emoji`

export const listEmoji = (communityId: string) =>
  request<{ emoji: WireEmoji[]; max: number }>(base(communityId))

export const createEmojiUpload = (communityId: string, bytes: number) =>
  request<{ id: string; upload_url: string }>(base(communityId), {
    method: 'POST',
    body: { bytes },
  })

export const finishEmoji = (
  communityId: string,
  id: string,
  sealed: { ciphertext: string; key_version: number },
) => request<{ emoji: WireEmoji }>(`${base(communityId)}/${id}`, { method: 'PUT', body: sealed })

export const deleteEmoji = (communityId: string, id: string) =>
  request<void>(`${base(communityId)}/${id}`, { method: 'DELETE' })
