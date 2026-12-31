// SPDX-License-Identifier: AGPL-3.0-only
import { request } from './http'
import type { SealedBody } from './messages'

/**
 * A scheduled message as the server keeps it (ADR 0121): sealed by the
 * author's app, sent at `send_at`. `held` is "key" while it waits to be
 * sealed again with a new key, "failed" when it can no longer go.
 */
export type ScheduledWire = {
  id: string
  channel_id: string | null
  community_id: string | null
  conversation_id: string | null
  thread: string | null
  reply_to: string | null
  ciphertext: string
  key_version: number
  send_at: string
  held: 'key' | 'failed' | null
  problem: 'reply_gone' | 'thread_gone' | 'not_allowed' | 'cannot_message' | 'failed' | null
}

type Where = { channel_id: string; thread?: string } | { conversation_id: string }

export type ScheduleBody = Pick<
  SealedBody,
  'ciphertext' | 'key_version' | 'search_tokens' | 'mentions' | 'mention' | 'reply_to'
> &
  Where & {
    send_at: string
    /** The message's number: it is scheduled once (ADR 0198). */
    client_id: string
  }

export type ScheduledChange = Partial<
  Pick<SealedBody, 'ciphertext' | 'key_version' | 'search_tokens' | 'mentions' | 'mention'>
> & { send_at?: string }

export const listScheduled = async () =>
  (await request<{ scheduled: ScheduledWire[] }>('/api/scheduled')).scheduled

export const createScheduled = async (body: ScheduleBody) =>
  (
    await request<{ scheduled: ScheduledWire }>('/api/scheduled', {
      method: 'POST',
      body,
      once: true,
    })
  ).scheduled

export const updateScheduled = async (id: string, body: ScheduledChange) =>
  (await request<{ scheduled: ScheduledWire }>(`/api/scheduled/${id}`, { method: 'PATCH', body }))
    .scheduled

export const sendScheduledNow = (id: string) =>
  request<void>(`/api/scheduled/${id}/send`, { method: 'POST' })

export const deleteScheduled = (id: string) =>
  request<void>(`/api/scheduled/${id}`, { method: 'DELETE' })
