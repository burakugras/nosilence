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

/** The pattern and colour of the user's card, or null for the ones their id gives (ADR 0160). */
export const saveLook = async (look: string | null) =>
  (await request<{ user: User }>('/api/me/look', { method: 'PUT', body: { look } })).user

/** What the user says about themselves on their card; empty for nothing (ADR 0160). */
export const saveBio = async (bio: string) =>
  (await request<{ user: User }>('/api/me/bio', { method: 'PUT', body: { bio } })).user

/** What someone's card says: their words, and the communities shared with them (ADR 0172). */
export const fetchAbout = (userId: string) =>
  request<{ bio: string | null; communities: string[] }>(`/api/users/${userId}/bio`)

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
