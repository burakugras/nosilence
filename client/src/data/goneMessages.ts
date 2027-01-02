// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A message deleted anywhere goes from this device's memory too, whichever page
 * is open (ADR 0193): from the messages kept of channels and conversations, and
 * with them what else quotes it (the inbox, what was saved, the newest message
 * on a card), and its files as they were opened.
 */
import type { Message } from '../api/messages'
import { forgetFiles } from '../attachments/files'
import type { KeptMessages } from '../communities/keptMessages'
import { withoutGone } from '../communities/messageHistory'
import { onUserEvent } from '../gateway/userLive'
import { changeKept, forgetKeptKey, keptKeys, recall } from './memoryCache'

export type Gone = { ids?: string[]; author_id?: string }

const MESSAGES = 'messages:'

/** Whether something in `value` is, or shows, one of them. Lists of lists are not that deep. */
function names(value: unknown, isGone: (o: Record<string, unknown>) => boolean, deep = 5): boolean {
  if (typeof value !== 'object' || value === null || deep === 0) return false
  if (Array.isArray(value)) return value.some((v) => names(v, isGone, deep - 1))
  const o = value as Record<string, unknown>
  return isGone(o) || Object.values(o).some((v) => names(v, isGone, deep - 1))
}

export function forgetMessages({ ids = [], author_id }: Gone) {
  const gone = new Set(ids)
  const isGone = (m: Pick<Message, 'id' | 'author'>) =>
    gone.has(m.id) || (!!author_id && m.author?.id === author_id)
  for (const key of keptKeys()) {
    if (key.startsWith(MESSAGES)) {
      const files = recall<KeptMessages>(key)!
        .messages.filter(isGone)
        .flatMap((m) => m.attachments ?? [])
      forgetFiles(files.map((f) => f.id))
      changeKept<KeptMessages>(key, (k) => ({
        ...k,
        messages: withoutGone(k.messages, isGone),
      }))
    } else if (names(recall(key), (o) => isGone(o as unknown as Message))) forgetKeptKey(key)
  }
}

/** While signed in. Returns a stop function. */
export const followGoneMessages = () =>
  onUserEvent((event, payload) => {
    if (event === 'messages_gone') forgetMessages(payload as Gone)
    if (event === 'dm_deleted') forgetMessages({ ids: [(payload as { id: string }).id] })
    // Edited while its conversation is closed: read afresh when it opens. An
    // open one keeps what it shows again by itself.
    if (event === 'dm_updated')
      forgetKeptKey(`${MESSAGES}${(payload as { conversation_id: string }).conversation_id}`)
  })
