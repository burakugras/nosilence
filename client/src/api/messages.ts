// SPDX-License-Identifier: AGPL-3.0-only
import type { AttachmentMeta } from '../attachments/files'
import { request } from './http'

/** One emoji on a message: how many put it there, and whether the user did. */
export type Reaction = { emoji: string; count: number; me: boolean }

/**
 * Who a message mentions (ADR 0017): ids the app picked out of the text, and
 * "everyone" or "here" (moderators and the owner). The server never reads the
 * text for them.
 */
export type Mentions = {
  mentions?: string[]
  mention?: 'everyone' | 'here' | null
  /** The message this one answers (ADR 0021). */
  reply_to?: string | null
  /** Files it carries (ADR 0027). */
  attachments?: AttachmentMeta[]
  /** A poll to make of the message (ADR 0039): the text is its question. */
  poll?: PollDraft
}

/** A new poll: its options (sealed with the text), the kind and how long it runs. */
export type PollDraft = { options: string[]; multiple: boolean; duration: number | null }

/**
 * A message's poll (ADR 0039). The server knows only how many options there
 * are; their words (choices) come from inside the sealed message.
 */
export type Poll = {
  options: number
  multiple: boolean
  ends_at: string | null
  ended_at: string | null
  choices?: string[]
}

/** The votes on a poll: per option, how many people voted, and what the user picked. */
export type PollVotes = { counts: number[]; voters: number; mine: number[] }

/** What a reply shows of the message it answers; `deleted` once that is gone. */
export type ReplyPreview = {
  id: string
  author?: { id: string; display_name: string; avatar?: number | null } | null
  text?: string
  deleted?: boolean
}

export type Message = {
  id: string
  /** Order within the channel, assigned by the server. */
  seq: number
  channel_id: string
  text: string
  /** Null when the author's account was deleted. */
  author: { id: string; display_name: string; avatar?: number | null } | null
  mentions?: string[]
  mention?: 'everyone' | 'here' | null
  /** The message this one answers, if any. */
  reply_to?: ReplyPreview | null
  /** Null or missing in live events: keep the reactions already shown. */
  reactions?: Reaction[] | null
  inserted_at: string
  /** Set when the author edited the text. */
  edited_at?: string | null
  /** How many more times the author can edit it (at most three edits). */
  edits_left?: number
  /** Pinned in its channel or conversation (ADR 0023). */
  pinned?: boolean
  /** Its files (ADR 0027), each with a link to download it. */
  attachments?: AttachmentMeta[]
  /** End-to-end encrypted with a key this device does not hold yet (ADR 0030). */
  locked?: boolean
  /** A poll (ADR 0039); its votes are missing in live events, like reactions. */
  poll?: Poll | null
  poll_votes?: PollVotes | null
}

/** Where the user stopped reading the channel, or null if never. */
export type ReadPosition = { message_id: string; seq: number } | null

export type MessagePage = {
  messages: Message[]
  /** Older messages remain. */
  has_more: boolean
  /** Newer messages remain: the page does not reach the present. */
  has_newer?: boolean
  read?: ReadPosition
}

/**
 * Which page of history: the latest (nothing), the one `before` a message,
 * the one `after` it, or the one `around` it (half a page on each side).
 */
export type PageCursor = { before?: string; after?: string; around?: string }

/** `?before=…` for a cursor, or nothing for the latest page. */
export function cursorQuery(cursor: PageCursor | string | undefined) {
  const c = typeof cursor === 'string' ? { before: cursor } : (cursor ?? {})
  const [key, id] = Object.entries(c).find(([, v]) => v) ?? []
  return key ? `?${key}=${encodeURIComponent(id!)}` : ''
}

/** One page of history, oldest first (see `PageCursor`; a string is `before`). */
export const listMessages = (channelId: string, cursor?: PageCursor | string) =>
  request<MessagePage>(`/api/channels/${channelId}/messages` + cursorQuery(cursor))

export const sendMessage = async (channelId: string, text: string, mentions: Mentions = {}) =>
  (
    await request<{ message: Message }>(`/api/channels/${channelId}/messages`, {
      method: 'POST',
      body: { text, ...mentions },
    })
  ).message

/** What an encrypted channel message carries (ADR 0030); see `keys/sealedMessages.ts`. */
export type SealedBody = {
  ciphertext: string
  key_version: number
  search_tokens: string[]
  mentions?: string[]
  mention?: 'everyone' | 'here' | null
  reply_to?: string | null
  attachments?: { id: string }[]
  poll?: { options: number; multiple: boolean; duration: number | null }
}

export const sendSealed = async (channelId: string, body: SealedBody) =>
  (
    await request<{ message: Message }>(`/api/channels/${channelId}/messages`, {
      method: 'POST',
      body,
    })
  ).message

export const editSealed = async (id: string, body: SealedBody) =>
  (await request<{ message: Message }>(`/api/messages/${id}`, { method: 'PATCH', body })).message

/** Moves the user's read position forward to `messageId` (never back). */
export const markRead = (channelId: string, messageId: string) =>
  request<void>(`/api/channels/${channelId}/read`, {
    method: 'POST',
    body: { message_id: messageId },
    // Often sent while leaving the channel or closing the page.
    keepalive: true,
  })

export const editMessage = async (id: string, text: string, mentions: Mentions = {}) =>
  (
    await request<{ message: Message }>(`/api/messages/${id}`, {
      method: 'PATCH',
      body: { text, ...mentions },
    })
  ).message

/** Who put an emoji on a message: the first names and how many in all (ADR 0018). */
export type Reactors = { names: string[]; total: number }

export const listReactors = (id: string, emoji: string) =>
  request<Reactors>(`/api/messages/${id}/reactions/${encodeURIComponent(emoji)}`)

/** Adds (`add`) or removes the user's `emoji` on a message. */
export const reactToMessage = (id: string, emoji: string, add: boolean) =>
  request<void>(`/api/messages/${id}/reactions/${encodeURIComponent(emoji)}`, {
    method: add ? 'PUT' : 'DELETE',
  })

/** Sets the user's choices on a poll (option numbers; none takes the vote back). */
export const votePoll = (id: string, choices: number[]) =>
  request<void>(`/api/messages/${id}/poll`, { method: 'PUT', body: { choices } })

/** Ends a poll early: its author, or a moderator or the owner. */
export const endPoll = (id: string) =>
  request<void>(`/api/messages/${id}/poll/end`, { method: 'POST' })

/** Who picked an option of a poll: the first names and how many in all. */
export const listPollVoters = (id: string, option: number) =>
  request<Reactors>(`/api/messages/${id}/poll/${option}`)

/** The pinned messages of a channel, the latest pinned first (ADR 0023). */
export const listPins = async (channelId: string) =>
  (await request<{ messages: Message[] }>(`/api/channels/${channelId}/pins`)).messages

/** Pins (`pin`) or unpins a message: moderators and the owner only. */
export const pinMessage = (id: string, pin: boolean) =>
  request<void>(`/api/messages/${id}/pin`, { method: pin ? 'PUT' : 'DELETE' })

export const deleteMessage = (id: string) =>
  request<void>(`/api/messages/${id}`, { method: 'DELETE' })

/** A 60-second ticket for opening the real-time connection. */
export const fetchSocketTicket = async () =>
  (await request<{ token: string }>('/api/socket-token', { method: 'POST' })).token
