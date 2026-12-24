// SPDX-License-Identifier: AGPL-3.0-only
import { request } from './http'

/** One of the last 30 days, in the owner's own time (ADR 0132). */
export type StatsDay = {
  day: string
  messages: number
  active: number
  voice_minutes: number
  joined: number
  left: number
}

export type CommunityStats = {
  days: StatsDay[]
  /** Minutes in voice per hour of the day (0-23), over the 30 days. */
  hours: number[]
  active_7: number
  active_30: number
  members: number
  channels: { id: string; name: string; kind: 'text' | 'voice'; messages: number }[]
  invites: {
    id: string
    created_by: string | null
    created_at: string
    active: boolean
    joined: number
  }[]
}

/** The owner's statistics for the last 30 days, with the days and hours of this device. */
export const getStats = (communityId: string) =>
  request<{ stats: CommunityStats }>(
    `/api/communities/${communityId}/stats?offset=${-new Date().getTimezoneOffset()}`,
  ).then((r) => r.stats)
