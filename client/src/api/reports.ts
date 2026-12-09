// SPDX-License-Identifier: AGPL-3.0-only
/** Reports to a community's moderators (ADR 0053). */
import { request } from './http'

export type ReportCategory =
  | 'spam'
  | 'harassment'
  | 'hate'
  | 'sexual'
  | 'violence'
  | 'other'
  /** Made by a member's app when the word filter hid a message. */
  | 'word_filter'
export type Resolution = 'dismissed' | 'deleted' | 'timed_out' | 'banned'

type Person = {
  id: string
  display_name: string
  username: string | null
  avatar?: number | null
}

export type Report = {
  id: string
  kind: 'message' | 'member'
  category: ReportCategory
  note: string | null
  status: 'open' | 'closed'
  resolution: Resolution | null
  resolved_by: string | null
  resolved_at: string | null
  /** Null when their account is gone. */
  reporter: Person | null
  target: Person | null
  /** A message report: the message as it was stored when reported, sealed. */
  message:
    | {
        id: string | null
        channel_id: string | null
        ciphertext: string | null
        key_version: number | null
        inserted_at: string | null
        /** Still in the channel (not deleted since). */
        exists: boolean
        /** The thread it is a reply in, if any (ADR 0040). */
        thread_id: string | null
      }
    | false
  at: string
}

const base = (communityId: string) => `/api/communities/${communityId}/reports`

export const reportMessage = (
  communityId: string,
  messageId: string,
  category: ReportCategory,
  note?: string,
) =>
  request<{ id: string }>(base(communityId), {
    method: 'POST',
    body: { message_id: messageId, category, note },
  })

export const reportMember = (
  communityId: string,
  userId: string,
  category: ReportCategory,
  note?: string,
) =>
  request<{ id: string }>(base(communityId), {
    method: 'POST',
    body: { user_id: userId, category, note },
  })

export const listReports = async (communityId: string, status: 'open' | 'closed' = 'open') =>
  (await request<{ reports: Report[] }>(`${base(communityId)}?status=${status}`)).reports

export const openReportCount = async (communityId: string) =>
  (await request<{ open: number }>(`${base(communityId)}/count`)).open

export const resolveReport = (communityId: string, reportId: string, resolution: Resolution) =>
  request<{ closed: number }>(`${base(communityId)}/${reportId}/resolve`, {
    method: 'POST',
    body: { resolution },
  })
