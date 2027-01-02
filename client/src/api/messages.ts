// SPDX-License-Identifier: AGPL-3.0-only
import type { AttachmentMeta } from '../attachments/files'
import type { LinkPreview } from '../links/preview'
import { request } from './http'

/** One emoji on a message: how many put it there, and whether the user did. */
export type Reaction = { emoji: string; count: number; me: boolean }

/**
 * Who a message mentions (ADR 0017): ids the app picked out of the text, and
 * "everyone" or "here" (moderators and the owner). The server never reads the
 * text for them.
 */
export type Mentions = {
  /** The message's number, when it may be sent again later (ADR 0196); else it gets one. */
  id?: string
  mentions?: string[]
  mention?: 'everyone' | 'here' | null
  /** The message this one answers (ADR 0021). */
  reply_to?: string | null
  /** Files it carries (ADR 0027). */
  attachments?: AttachmentMeta[]
  /** A poll to make of the message (ADR 0039): the text is its question.
   * Or a group post (ADR 0118): the text is the game. */
  poll?: PollDraft | GroupDraft
  /** The card of the message's first link (ADR 0041), its picture sent. */
  link?: LinkPreview
  /** A forwarded message's origin (ADR 0043), sealed with it. */
  forwarded?: Forwarded
  /** A community sticker's id (ADR 0065): the message is the sticker. */
  sticker?: string
}

/**
 * Where a forwarded message was first written (ADR 0043): a name for
 * everyone, and a link for people who can read it there.
 */
export type Forwarded = {
  /** "#general · Board Games", or "a direct message". */
  from: string
  /** When it was first written. */
  at: string
  /** Its page in the app (`/c/…?m=…` or `/messages/…?m=…`). */
  href?: string
  /** The community or conversation it is in, to know whether the reader is there. */
  community?: string
  conversation?: string
}

/** A new poll: its options (sealed with the text), the kind and how long it runs. */
export type PollDraft = { options: string[]; multiple: boolean; duration: number | null }

/**
 * A new group post (ADR 0118, "looking for a group"): the group's size (its
 * author included), when it starts (null: now) and a note, sealed with the game.
 */
export type GroupDraft = { kind: 'lfg'; size: number; starts_at: string | null; note: string }

export const isGroupDraft = (p: PollDraft | GroupDraft): p is GroupDraft => 'kind' in p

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
  /** A group post (ADR 0118): its size and start; its note is `choices[0]`. */
  kind?: 'lfg'
  size?: number
  starts_at?: string | null
}

/** The votes on a poll: per option, how many people voted, and what the user picked. */
export type PollVotes = {
  counts: number[]
  voters: number
  mine: number[]
  /** A group post's people who joined, first come first (ADR 0118). */
  joined?: string[]
}

/** What a reply shows of the message it answers; `deleted` once that is gone. */
export type ReplyPreview = {
  id: string
  author?: { id: string; display_name: string; avatar?: number | null } | null
  text?: string
  deleted?: boolean
  /** The answered message is a voice message (ADR 0046). */
  voice?: boolean
  /** A sticker's reply says so (ADR 0065). */
  sticker?: boolean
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
  /** Not shown: it does not come from the person it names (ADR 0202). */
  forged?: boolean
  /** A community sticker's id (ADR 0065): the message is the sticker. */
  sticker?: string
  /** A poll (ADR 0039); its votes are missing in live events, like reactions. */
  poll?: Poll | null
  poll_votes?: PollVotes | null
  /** The message whose thread this reply is in (ADR 0040). */
  thread_id?: string | null
  /** Its own thread: how many replies, and the reader's state. */
  thread?: ThreadSummary | null
  /** A thread's first message that was deleted: an empty shell. */
  deleted?: boolean
  /** The card of its first link (ADR 0041), sealed with the text. */
  link?: LinkPreview
  /** Forwarded from elsewhere (ADR 0043). */
  forwarded?: Forwarded
  /** A call's line in a conversation (ADR 0110); the author started it. */
  /** `declined`: the user turned it down (ADR 0130); only they are told. */
  call?: { duration_s: number; missed: boolean; declined?: boolean } | null
  /**
   * Posted by a webhook (ADR 0123), not end-to-end encrypted: the name it
   * posted with, and its picture. `author` is null then.
   */
  webhook?: { id: string | null; name: string; avatar: number | null } | null
  /** A webhook post's card. */
  embed?: WebhookEmbed | null
}

/** A webhook post's card (ADR 0123): a Discord-like embed's simple part. */
export type WebhookEmbed = {
  title?: string
  description?: string
  /** http or https only. */
  url?: string
  /** 0xRRGGBB. */
  color?: number
}

export type ThreadSummary = {
  replies: number
  last_at: string
  following: boolean
  unread: number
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
  /** How many followed threads have unread replies (a channel's own flow). */
  threads_unread?: number
  /** The message a thread's page hangs from. */
  root?: Message | null
}

/**
 * Which page of history: the latest (nothing), the one `before` a message,
 * the one `after` it, or the one `around` it (half a page on each side).
 * `before` and `after` take its `seq`, which leads on even when the message is
 * gone (ADR 0214); `around` its id.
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

/** A page of a thread (ADR 0040): its replies, and the message it hangs from. */
export const listThreadMessages = (
  channelId: string,
  threadId: string,
  cursor?: PageCursor | string,
) => {
  const query = cursorQuery(cursor)
  const thread = `thread=${encodeURIComponent(threadId)}`
  return request<MessagePage>(
    `/api/channels/${channelId}/messages` + (query ? `${query}&${thread}` : `?${thread}`),
  )
}

/** A channel's threads, the latest reply first. */
export const listThreads = async (channelId: string) =>
  (await request<{ threads: Message[] }>(`/api/channels/${channelId}/threads`)).threads

export const markThreadRead = (channelId: string, threadId: string, messageId: string) =>
  request<void>(`/api/channels/${channelId}/threads/${threadId}/read`, {
    method: 'POST',
    body: { message_id: messageId },
    keepalive: true,
  })

export const followThread = (channelId: string, threadId: string, follow: boolean) =>
  request<void>(`/api/channels/${channelId}/threads/${threadId}/follow`, {
    method: follow ? 'PUT' : 'DELETE',
  })

export const sendMessage = async (channelId: string, text: string, mentions: Mentions = {}) =>
  (
    await request<{ message: Message }>(`/api/channels/${channelId}/messages`, {
      method: 'POST',
      body: { text, ...mentions },
    })
  ).message

/** What an encrypted channel message carries (ADR 0030); see `keys/sealedMessages.ts`. */
export type SealedBody = {
  /** The message's number (ADR 0196): sent again with it, it is still one message. */
  client_id?: string
  ciphertext: string
  key_version: number
  search_tokens: string[]
  mentions?: string[]
  mention?: 'everyone' | 'here' | null
  reply_to?: string | null
  attachments?: { id: string }[]
  poll?:
    | { options: number; multiple: boolean; duration: number | null }
    | { kind: 'lfg'; size: number; starts_at: string | null }
  thread?: string
}

export const sendSealed = async (channelId: string, body: SealedBody) =>
  (
    await request<{ message: Message }>(`/api/channels/${channelId}/messages`, {
      method: 'POST',
      body,
      once: !!body.client_id,
    })
  ).message

export const editSealed = async (id: string, body: SealedBody) =>
  (await request<{ message: Message }>(`/api/messages/${id}`, { method: 'PATCH', body })).message

/** What a message said before an edit (ADR 0122), sealed as it was. */
export type MessageVersion = {
  ciphertext: string
  key_version: number
  written_at: string
  replaced_at: string
}

/** A channel message's earlier versions, oldest first: its author and moderators only. */
export const messageHistory = async (id: string) =>
  (await request<{ versions: MessageVersion[] }>(`/api/messages/${id}/history`)).versions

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
    once: true,
  })

/** Sets the user's choices on a poll (option numbers; none takes the vote back). */
export const votePoll = (id: string, choices: number[]) =>
  request<void>(`/api/messages/${id}/poll`, { method: 'PUT', body: { choices }, once: true })

/** Ends a poll early: its author, or a moderator or the owner. */
export const endPoll = (id: string) =>
  request<void>(`/api/messages/${id}/poll/end`, { method: 'POST' })

/** Who picked an option of a poll: the first names and how many in all. */
export const listPollVoters = (id: string, option: number) =>
  request<Reactors>(`/api/messages/${id}/poll/${option}`)

/** The pinned messages of a channel, the latest pinned first (ADR 0023). */
export const listPins = async (channelId: string) =>
  (await request<{ messages: Message[] }>(`/api/channels/${channelId}/pins`)).messages

/** Messages with files, the newest first (ADR 0162). */
export type FilesPage = { messages: Message[]; has_more: boolean }

/** A page of a channel's messages with files; `before` is the `seq` to go on from. */
export const listWithFiles = (channelId: string, before?: number) =>
  request<FilesPage>(
    `/api/channels/${channelId}/files` + (before === undefined ? '' : `?before=${before}`),
  )

/** Pins (`pin`) or unpins a message: moderators and the owner only. */
export const pinMessage = (id: string, pin: boolean) =>
  request<void>(`/api/messages/${id}/pin`, { method: pin ? 'PUT' : 'DELETE' })

export const deleteMessage = (id: string) =>
  request<void>(`/api/messages/${id}`, { method: 'DELETE' })

/** A 60-second ticket for opening the real-time connection. */
export const fetchSocketTicket = () =>
  request<{ token: string; user_id?: string }>('/api/socket-token', { method: 'POST' })
