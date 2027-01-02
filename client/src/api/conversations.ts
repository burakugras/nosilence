// SPDX-License-Identifier: AGPL-3.0-only
import type { MessageApi } from '../communities/channel/messageApi'
import { request } from './http'
import { makeOnce } from './makeOnce'
import {
  cursorQuery,
  type Message,
  type MessagePage,
  type MessageVersion,
  type SealedBody,
} from './messages'
import type { Person } from './social'

export type ConversationSummary = {
  id: string
  kind: 'direct' | 'group'
  /** Groups only, optional. */
  name: string | null
  owner_id: string | null
  members: Person[]
  last_message_at: string | null
  /** Messages from others not read yet (up to 100). */
  unread: number
  /** False when the user cannot write here (a block, or no permission to start). */
  can_write?: boolean
}

export const listConversations = async () =>
  (await request<{ conversations: ConversationSummary[] }>('/api/conversations')).conversations

/** The direct conversation with someone, created on first use. */
export const openDirect = async (userId: string) =>
  (
    await request<{ conversation: { id: string } }>('/api/conversations', {
      method: 'POST',
      body: { user_id: userId },
    })
  ).conversation.id

export const createGroup = async (memberIds: string[], name: string) =>
  (
    await makeOnce(['group', memberIds, name], (client_id) =>
      request<{ conversation: { id: string } }>('/api/conversations', {
        method: 'POST',
        body: { member_ids: memberIds, name, client_id },
        once: true,
      }),
    )
  ).conversation.id

export const renameGroup = (id: string, name: string) =>
  request<void>(`/api/conversations/${id}`, { method: 'PATCH', body: { name } })

export const addMembers = (id: string, userIds: string[]) =>
  request<void>(`/api/conversations/${id}/members`, { method: 'POST', body: { user_ids: userIds } })

/** Leaving (own id), or the creator removing someone. */
export const removeMember = (id: string, userId: string) =>
  request<void>(`/api/conversations/${id}/members/${userId}`, { method: 'DELETE' })

/** A conversation message as the chat view expects (it keys messages by "channel"). */
export type ConversationMessage = Omit<Message, 'channel_id'> & { conversation_id: string }
export const asMessage = ({ conversation_id, ...m }: ConversationMessage): Message => ({
  ...m,
  channel_id: conversation_id,
})

/**
 * A conversation's message functions as the server offers them (ADR 0031).
 * Messages are sealed and opened by `keys/sealedMessages.ts`, which the chat
 * view uses; sending and editing take only sealed bodies.
 */
export const conversationApi: Omit<MessageApi, 'send' | 'edit'> = {
  list: async (id, cursor) => {
    const page = await request<Omit<MessagePage, 'messages'> & { messages: ConversationMessage[] }>(
      `/api/conversations/${id}/messages` + cursorQuery(cursor),
    )
    return { ...page, messages: page.messages.map(asMessage) }
  },
  reactors: (messageId, emoji) =>
    request(`/api/conversation-messages/${messageId}/reactions/${encodeURIComponent(emoji)}`),
  react: (messageId, emoji, add) =>
    request<void>(
      `/api/conversation-messages/${messageId}/reactions/${encodeURIComponent(emoji)}`,
      { method: add ? 'PUT' : 'DELETE', once: true },
    ),
  remove: (messageId) =>
    request<void>(`/api/conversation-messages/${messageId}`, { method: 'DELETE' }),
  vote: (messageId, choices) =>
    request<void>(`/api/conversation-messages/${messageId}/poll`, {
      method: 'PUT',
      body: { choices },
      once: true,
    }),
  endPoll: (messageId) =>
    request<void>(`/api/conversation-messages/${messageId}/poll/end`, { method: 'POST' }),
  pollVoters: (messageId, option) =>
    request(`/api/conversation-messages/${messageId}/poll/${option}`),
  pins: async (id) =>
    (
      await request<{ messages: ConversationMessage[] }>(`/api/conversations/${id}/pins`)
    ).messages.map(asMessage),
  files: async (id, before) => {
    const page = await request<{ messages: ConversationMessage[]; has_more: boolean }>(
      `/api/conversations/${id}/files` + (before === undefined ? '' : `?before=${before}`),
    )
    return { ...page, messages: page.messages.map(asMessage) }
  },
  pin: (messageId, pin) =>
    request<void>(`/api/conversation-messages/${messageId}/pin`, {
      method: pin ? 'PUT' : 'DELETE',
    }),
  markRead: (id, messageId) =>
    request<void>(`/api/conversations/${id}/read`, {
      method: 'POST',
      body: { message_id: messageId },
    }),
}

/** Sends a sealed message. Conversations have no "everyone"/"here": only named people. */
export const sendConversationSealed = async (id: string, body: SealedBody) =>
  asMessage(
    (
      await request<{ message: ConversationMessage }>(`/api/conversations/${id}/messages`, {
        method: 'POST',
        body: { ...body, mention: undefined },
        once: !!body.client_id,
      })
    ).message,
  )

/** A conversation message's earlier versions (ADR 0122): its author only. */
export const conversationMessageHistory = async (messageId: string) =>
  (await request<{ versions: MessageVersion[] }>(`/api/conversation-messages/${messageId}/history`))
    .versions

export const editConversationSealed = async (messageId: string, body: SealedBody) =>
  asMessage(
    (
      await request<{ message: ConversationMessage }>(`/api/conversation-messages/${messageId}`, {
        method: 'PATCH',
        body: { ...body, mention: undefined },
      })
    ).message,
  )
