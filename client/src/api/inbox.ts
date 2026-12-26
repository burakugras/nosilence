// SPDX-License-Identifier: AGPL-3.0-only
import type { ConversationMessage } from './conversations'
import { request } from './http'
import type { Message } from './messages'

/** Which items the inbox shows (ADR 0049); missed calls (ADR 0112) and group posts (ADR 0118) too. */
export type InboxFilter = 'all' | 'mentions' | 'replies' | 'calls' | 'groups' | 'reminders'

type Common = {
  /**
   * `call`: a call the user was not in (ADR 0112). `group`: someone joined
   * the user's group post (ADR 0118).
   */
  kind: 'mention' | 'reply' | 'everyone' | 'call' | 'group' | 'reminder'
  /** Not yet read where it is; for a group post, a join since the user last looked. */
  unread: boolean
  /** For a group post: who joined last, first; how many are in it, the author too. */
  group?: { joined: GroupJoiner[]; count: number; size: number }
  /** For a reminder (ADR 0120): when it was for, and when it fired. */
  reminder?: { at: string; fired_at: string | null }
}

export type GroupJoiner = { id: string; display_name: string; avatar: number | null }

/** One item, sealed, with where it is and why it is there. */
export type InboxItem =
  | (Common & {
      place: 'channel'
      community_id: string
      community_name: string | null
      channel_name: string
      channel_kind: 'text' | 'voice'
      message: Message
    })
  | (Common & {
      /** `direct` only for a missed call. */
      place: 'group' | 'direct'
      conversation_id: string
      conversation_name: string | null
      message: ConversationMessage
    })

export type InboxPage = {
  items: InboxItem[]
  next: string | null
  /** Whether group chats come in too. */
  group_chats: boolean
}

export function listInbox({
  kind = 'all',
  unread = false,
  before,
}: { kind?: InboxFilter; unread?: boolean; before?: string } = {}) {
  const q = new URLSearchParams({ kind })
  if (unread) q.set('unread', 'true')
  if (before) q.set('before', before)
  return request<InboxPage>(`/api/inbox?${q}`)
}

/** Group chats in the inbox or not; the user's other devices follow. */
export const setInboxGroupChats = (on: boolean) =>
  request<void>('/api/inbox/settings', { method: 'PUT', body: { group_chats: on } })

/** What came since the user last looked, up to 99. */
export const inboxCount = async () => (await request<{ count: number }>('/api/inbox/count')).count

export const markInboxSeen = () => request<void>('/api/inbox/seen', { method: 'POST' })
