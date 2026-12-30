// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A community's messages kept in memory (ADR 0080), and channels made ready
 * before they are opened (ADR 0192): their latest page is asked for and opened
 * ahead, so the first visit shows it at once, as going back does.
 *
 * Nothing here is new to anyone: the server gives a page only to who may read
 * it, being asked for one is not "read", no file is fetched, and it stays in
 * memory only, for as long as the user is in the community and signed in.
 */
import type { Message } from '../api/messages'
import type { LiveEvent } from '../gateway/types'
import { changeKept, forgetKeptKey, keep, keptOf, recall, stillKept } from '../data/memoryCache'
import { channelApi } from '../keys/sealedMessages'
import { KEPT_MESSAGES, messagesKey, type KeptMessages } from './keptMessages'
import { merge, withReactions } from './messageHistory'

/** At most this many channels are made ready by themselves, one after another. */
export const READY_CHANNELS = 6
/** After the community stands there, and between two of them. */
export const READY_AFTER_MS = 1000
const BETWEEN_MS = 100

// Channels being made ready; true once something happened in one meanwhile, so
// that its page may be from before that.
const onTheWay = new Map<string, boolean>()

/** Makes a channel ready, unless it is or is about to be. */
export async function readyChannel(communityId: string, channelId: string): Promise<void> {
  const key = messagesKey(channelId)
  if (onTheWay.has(channelId) || recall(key)) return
  const still = stillKept(communityId)
  onTheWay.set(channelId, false)
  try {
    const page = await channelApi(communityId, channelId).list(channelId)
    // Signed out or gone from there, opened by the user, or changed meanwhile.
    if (!still() || onTheWay.get(channelId) !== false || recall(key)) return
    keep<KeptMessages>(
      key,
      {
        messages: page.messages.slice(-KEPT_MESSAGES),
        hasMore: page.has_more || page.messages.length > KEPT_MESSAGES,
        readSeq: page.read?.seq ?? -1,
      },
      communityId,
    )
  } catch {
    // Opening it asks again, and says what is wrong.
  } finally {
    onTheWay.delete(channelId)
  }
}

/** Those with something new first, then as they are listed. */
export function worthReadying(
  channels: { id: string; kind: string }[],
  unread: Record<string, number>,
  mentions: Record<string, number>,
  muted: (channelId: string) => boolean,
): string[] {
  const rank = (id: string) => (mentions[id] ? 2 : unread[id] && !muted(id) ? 1 : 0)
  return channels
    .filter((c) => rank(c.id) > 0 || (c.kind === 'text' && !muted(c.id)))
    .sort((a, b) => rank(b.id) - rank(a.id))
    .slice(0, READY_CHANNELS)
    .map((c) => c.id)
}

/** Makes `ids` ready one after another, in quiet moments. Returns a stop function. */
export function readyInTurn(communityId: string, ids: () => string[]): () => void {
  let stopped = false
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  void (async () => {
    await pause(READY_AFTER_MS)
    // Nobody is about to click in a window out of sight.
    if (stopped || document.hidden) return
    for (const id of ids()) {
      if (stopped || document.hidden) return
      await readyChannel(communityId, id)
      await pause(BETWEEN_MS)
    }
  })()
  return () => {
    stopped = true
  }
}

/** Passing over a channel on the way to another is not going to it. */
const NEAR_MS = 60
let near: ReturnType<typeof setTimeout> | undefined

/** For a channel's link: ready once pointed at, pressed or reached with the keys. */
export function readyWhenNear(communityId: string, channelId: string) {
  const now = () => void readyChannel(communityId, channelId)
  return {
    onPointerEnter: (e: { pointerType: string }) => {
      clearTimeout(near)
      if (e.pointerType === 'mouse') near = setTimeout(now, NEAR_MS)
    },
    onPointerLeave: () => clearTimeout(near),
    onPointerDown: now,
    onFocus: now,
  }
}

const changeAll = (communityId: string, change: (messages: Message[]) => Message[]) => {
  for (const key of keptOf(communityId))
    if (key.startsWith('messages:'))
      changeKept<KeptMessages>(key, (k) => ({ ...k, messages: change(k.messages) }))
}

/**
 * What happens in the community also happens to the messages kept of it: a
 * deleted one does not stay in memory, nor show for a moment when its channel
 * opens. The channel on screen (`open`) sees to its own.
 */
export function noteInKept(communityId: string, event: LiveEvent, open: string | undefined) {
  const touched = (channelId?: string) => {
    for (const id of onTheWay.keys())
      if (channelId === undefined || id === channelId) onTheWay.set(id, true)
  }
  switch (event.type) {
    case 'message_created': {
      const { message } = event
      touched(message.channel_id)
      if (message.thread_id || message.channel_id === open) return
      return changeKept<KeptMessages>(messagesKey(message.channel_id), (k) => {
        const all = merge(k.messages, [message])
        return {
          ...k,
          messages: all.slice(-KEPT_MESSAGES),
          hasMore: k.hasMore || all.length > KEPT_MESSAGES,
        }
      })
    }
    case 'message_updated': {
      const { message } = event
      touched(message.channel_id)
      return changeAll(communityId, (ms) =>
        ms.map((m) => (m.id === message.id ? withReactions(message, m) : m)),
      )
    }
    case 'message_deleted':
      touched(event.channel_id)
      return changeAll(communityId, (ms) => ms.filter((m) => m.id !== event.id))
    case 'messages_deleted': {
      touched()
      const gone = new Set(event.ids)
      return changeAll(communityId, (ms) => ms.filter((m) => !gone.has(m.id)))
    }
    case 'account_deleted':
      touched()
      return changeAll(communityId, (ms) =>
        event.messages_deleted
          ? ms.filter((m) => m.author?.id !== event.user_id)
          : ms.map((m) => (m.author?.id === event.user_id ? { ...m, author: null } : m)),
      )
  }
}

/** Forgets the messages of channels that are no longer there. */
export function forgetGoneChannels(communityId: string, channels: { id: string }[]) {
  const there = new Set(channels.map((c) => c.id))
  for (const key of keptOf(communityId))
    if (key.startsWith('messages:') && !there.has(key.split(':')[1])) forgetKeptKey(key)
}
