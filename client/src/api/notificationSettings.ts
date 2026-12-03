// SPDX-License-Identifier: AGPL-3.0-only
import { request } from './http'
import type { ChannelKind } from './communities'

/** How something notifies (ADR 0018): every message, mentions only, or nothing. */
export type Level = 'all' | 'mentions' | 'none'
export type LevelTarget = 'community' | 'channel' | 'conversation'

export type LevelSetting = { type: LevelTarget; id: string; level: Level; until: string | null }

export const listNotificationSettings = async () =>
  (await request<{ settings: LevelSetting[] }>('/api/notification-settings')).settings

/** Sets a level; `until` is an ISO time, or null for "until I turn it back on". */
export const putNotificationSetting = (
  type: LevelTarget,
  id: string,
  level: Level,
  until: string | null,
) =>
  request<void>(`/api/notification-settings/${type}/${id}`, {
    method: 'PUT',
    body: { level, until },
  })

/** Back to the default (the community's level for a channel, else every message). */
export const clearNotificationSetting = (type: LevelTarget, id: string) =>
  request<void>(`/api/notification-settings/${type}/${id}`, { method: 'DELETE' })

/** A message that notified the user, as the bell's list shows it (ADR 0019). */
export type RecentNotification = {
  message_id: string
  channel_id: string
  channel_name: string
  /** A voice channel's chat (ADR 0037) is named differently. */
  channel_kind?: ChannelKind
  /** A thread's reply (ADR 0040): the thread it is in. */
  thread_id?: string | null
  author: { id: string; display_name: string; avatar?: number | null }
  /** Opened on the device from `ciphertext` (ADR 0030). */
  text: string
  ciphertext?: string
  key_version?: number
  inserted_at: string
  unread: boolean
  mentioned: boolean
}

export const listRecentNotifications = async (communityId: string) =>
  (
    await request<{ notifications: RecentNotification[] }>(
      `/api/communities/${communityId}/notifications`,
    )
  ).notifications
