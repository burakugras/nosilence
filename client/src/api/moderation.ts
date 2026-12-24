// SPDX-License-Identifier: AGPL-3.0-only
/** Bans, timeouts and the moderation log of a community (ADR 0034). */
import { request } from './http'

export type Ban = {
  user: { id: string; display_name: string; username: string | null }
  banned_by: string | null
  reason: string | null
  banned_at: string
}

export type LogEntry = {
  id: string
  action:
    | 'remove'
    | 'ban'
    | 'unban'
    | 'timeout'
    | 'end_timeout'
    | 'resolve_report'
    | 'slow_mode'
    | 'word_filter'
    | 'webhook'
  /** Who did it (null: their account is gone). */
  actor: string | null
  target: { id: string | null; display_name: string | null; username: string | null }
  reason: string | null
  details: {
    until?: string
    deleted_messages?: number
    /** A reviewed report (ADR 0053): what was done, and how many it closed. */
    resolution?: 'dismissed' | 'deleted' | 'timed_out' | 'banned'
    reports?: number
    /** Slow mode (ADR 0053): the channel's name then, and its seconds (0: off). */
    channel?: string
    seconds?: number
    /** The word filter was saved (true) or turned off (false). */
    on?: boolean
    /** A webhook (ADR 0123) made, given a new link, or deleted; its name. */
    change?: 'created' | 'renewed' | 'deleted'
    name?: string
  }
  at: string
}

/** What a ban may delete with it. */
export type DeleteMessages = 'none' | '1h' | '24h' | '7d'

export const listBans = async (communityId: string) =>
  (await request<{ bans: Ban[] }>(`/api/communities/${communityId}/bans`)).bans

export const ban = (
  communityId: string,
  userId: string,
  options: { reason?: string; delete_messages: DeleteMessages },
) =>
  request<void>(`/api/communities/${communityId}/bans/${userId}`, {
    method: 'PUT',
    body: options,
  })

export const unban = (communityId: string, userId: string) =>
  request<void>(`/api/communities/${communityId}/bans/${userId}`, { method: 'DELETE' })

/** Times a member out for `seconds`, or ends a timeout (0). */
export const timeOut = async (
  communityId: string,
  userId: string,
  seconds: number,
  reason?: string,
) =>
  (
    await request<{ timed_out_until: string | null }>(
      `/api/communities/${communityId}/members/${userId}/timeout`,
      { method: 'PUT', body: { seconds, reason } },
    )
  ).timed_out_until

export const moderationLog = (communityId: string) =>
  request<{ entries: LogEntry[]; kept_days: number }>(
    `/api/communities/${communityId}/moderation-log`,
  )
