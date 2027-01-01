// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Webhooks (ADR 0123): outside services post into a text channel through a
 * secret link. Owners and moderators manage them; the link is shown once.
 */
import { request } from './http'

export type Webhook = {
  id: string
  channel_id: string
  name: string
  /** Picture version, or null for none. */
  avatar: number | null
  created_at: string
  last_used_at: string | null
  /** Who held its link was removed: it takes nothing until the link is renewed (ADR 0205). */
  stopped?: boolean
}

/** A new or renewed webhook, with its link: the only time the link is shown. */
export type WebhookWithUrl = { webhook: Webhook; url: string }

export const listWebhooks = async (channelId: string) =>
  (await request<{ webhooks: Webhook[] }>(`/api/channels/${channelId}/webhooks`)).webhooks

export const createWebhook = (channelId: string, name: string) =>
  request<WebhookWithUrl>(`/api/channels/${channelId}/webhooks`, {
    method: 'POST',
    body: { name },
  })

export const renameWebhook = async (id: string, name: string) =>
  (await request<{ webhook: Webhook }>(`/api/webhooks/${id}`, { method: 'PATCH', body: { name } }))
    .webhook

/** A new link; the old one stops working at once. */
export const renewWebhook = (id: string) =>
  request<WebhookWithUrl>(`/api/webhooks/${id}/renew`, { method: 'POST' })

/** A 256×256 WebP picture as Base64 (see `ui/avatarImage.ts`). */
export const setWebhookAvatar = async (id: string, webpBase64: string) =>
  (
    await request<{ webhook: Webhook }>(`/api/webhooks/${id}/avatar`, {
      method: 'PUT',
      body: { image: webpBase64 },
    })
  ).webhook

export const removeWebhookAvatar = async (id: string) =>
  (await request<{ webhook: Webhook }>(`/api/webhooks/${id}/avatar`, { method: 'DELETE' })).webhook

/** Its posts stay, under the name they were posted with. */
export const deleteWebhook = (id: string) =>
  request<void>(`/api/webhooks/${id}`, { method: 'DELETE' })
