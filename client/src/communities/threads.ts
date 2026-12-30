// SPDX-License-Identifier: AGPL-3.0-only
import { serverNow } from '../data/clock'
import { t } from '../i18n'
import type { Message, ThreadSummary } from '../api/messages'
import { plainText } from './format'

/** How long a thread's title may be (its first message's first line). */
export const MAX_TITLE = 80

/**
 * A thread's title (ADR 0040, Burak's choice): the first line of the message
 * it hangs from, without formatting, shortened.
 */
export function threadTitle(root: Pick<Message, 'text' | 'deleted' | 'locked' | 'poll'>) {
  if (root.deleted) return t('communities.deletedMessage')
  if (root.locked) return t('communities.thread')
  const line =
    plainText(root.text)
      .split('\n')
      .map((l) => l.trim())
      .find(Boolean) ?? ''
  if (!line) return root.poll ? t('communities.poll') : t('communities.thread')
  const chars = [...line]
  return chars.length > MAX_TITLE ? `${chars.slice(0, MAX_TITLE - 1).join('')}…` : line
}

/**
 * A thread's first message after a reply arrived (live): one more reply. The
 * reader follows it by writing, being named, or having started it with this
 * first reply (as the server decides); a followed thread not open now gains
 * an unread reply.
 */
export function withThreadReply(
  root: Message,
  reply: Message,
  me: string,
  openThreadId?: string,
): Message {
  const before = root.thread
  const mine = reply.author?.id === me
  const named = (reply.mentions ?? []).includes(me)
  const started = !before && root.author?.id === me
  const following = mine || named || started || (before?.following ?? false)
  const unseen = following && !mine && openThreadId !== root.id
  const summary: ThreadSummary = {
    replies: (before?.replies ?? 0) + 1,
    last_at: reply.inserted_at,
    following,
    unread: mine || openThreadId === root.id ? 0 : (before?.unread ?? 0) + (unseen ? 1 : 0),
  }
  return { ...root, thread: summary }
}

/** One reply fewer; none left, no thread. */
export function withoutThreadReply(root: Message): Message {
  const thread = root.thread
  if (!thread) return root
  if (thread.replies <= 1) return { ...root, thread: null }
  return { ...root, thread: { ...thread, replies: thread.replies - 1 } }
}

/** "1 reply", "12 replies". */
export const repliesText = (n: number) => t('communities.replies', { count: n })

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function agoText(iso: string, now = serverNow()) {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000)
  if (minutes < 1) return t('communities.justNow')
  if (minutes < 60) return t('communities.minAgo', { minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('communities.hAgo', { hours })
  const days = Math.floor(hours / 24)
  return t('communities.daysAgo', { count: days })
}

/** The address part that opens a thread's reply (ADR 0040); nothing for others. */
export const threadLink = (messageId: string, threadId?: string | null) =>
  threadId ? `?m=${messageId}&t=${threadId}` : ''

/** How many of `threads` the reader follows with unread replies. */
export const unreadThreads = (threads: Message[]) =>
  threads.filter((t) => t.thread?.following && t.thread.unread > 0).length
