// SPDX-License-Identifier: AGPL-3.0-only
import type { StatusChoice, User } from './accounts'
import { request } from './http'

/** The account's language (ADR 0084). */
export const saveLocale = async (locale: string) =>
  (await request<{ user: User }>('/api/me/locale', { method: 'PUT', body: { locale } })).user

/** A new display name (ADR 0106): shown to friends and in communities. */
export const saveDisplayName = async (display_name: string) =>
  (
    await request<{ user: User }>('/api/me/display_name', {
      method: 'PUT',
      body: { display_name },
    })
  ).user

/** Stores a new profile picture (a 256×256 WebP made by `ui/avatarImage.ts`). */
export const uploadAvatar = async (webpBase64: string) =>
  (await request<{ user: User }>('/api/me/avatar', { method: 'PUT', body: { image: webpBase64 } }))
    .user

export const removeAvatar = async () =>
  (await request<{ user: User }>('/api/me/avatar', { method: 'DELETE' })).user

/** Status choice, and a short text (empty for none) that may end at `expires_at`. */
export const saveStatus = async (status: {
  status: StatusChoice
  text: string
  expires_at: string | null
}) => (await request<{ user: User }>('/api/me/status', { method: 'PUT', body: status })).user
