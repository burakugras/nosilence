// SPDX-License-Identifier: AGPL-3.0-only
import { request } from './http'
import type { Message } from './messages'

/** Which items the inbox shows (ADR 0049). */
export type InboxFilter = 'all' | 'mentions' | 'replies'

/** One item, sealed, with where it is and why it is there. */
export type InboxItem = {
  kind: 'mention' | 'reply' | 'everyone'
  community_id: string
  community_name: string | null
  channel_name: string
  channel_kind: 'text' | 'voice'
  /** Not yet read in its channel or thread. */
  unread: boolean
  message: Message
}

export function listInbox({
  kind = 'all',
  unread = false,
  before,
}: { kind?: InboxFilter; unread?: boolean; before?: string } = {}) {
  const q = new URLSearchParams({ kind })
  if (unread) q.set('unread', 'true')
  if (before) q.set('before', before)
  return request<{ items: InboxItem[]; next: string | null }>(`/api/inbox?${q}`)
}

/** What came since the user last looked, up to 99. */
export const inboxCount = async () => (await request<{ count: number }>('/api/inbox/count')).count

export const markInboxSeen = () => request<void>('/api/inbox/seen', { method: 'POST' })
