// SPDX-License-Identifier: AGPL-3.0-only
// A community's stickers (ADR 0065), as the server keeps them: sealed.
import type { WireEmoji } from './emoji'
import { request } from './http'

export type WireSticker = WireEmoji

const base = (communityId: string) => `/api/communities/${communityId}/stickers`

export const listStickers = (communityId: string) =>
  request<{ stickers: WireSticker[]; max: number }>(base(communityId))

export const createStickerUpload = (communityId: string, bytes: number) =>
  request<{ id: string; upload_url: string }>(base(communityId), {
    method: 'POST',
    body: { bytes },
  })

export const finishSticker = (
  communityId: string,
  id: string,
  sealed: { ciphertext: string; key_version: number },
) =>
  request<{ sticker: WireSticker }>(`${base(communityId)}/${id}`, { method: 'PUT', body: sealed })

export const deleteSticker = (communityId: string, id: string) =>
  request<void>(`${base(communityId)}/${id}`, { method: 'DELETE' })
