// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/**
 * The user's conversations (ADR 0015), for the messages page and the unread
 * badge in the header. Reloaded when the user's topic says something changed.
 */
import { useSyncExternalStore } from 'react'
import { listConversations, type ConversationSummary } from '../api/conversations'
import { forgetKeptOf } from '../data/memoryCache'
import { soon } from '../data/soon'
import { onUserEvent } from '../gateway/userLive'

let list: ConversationSummary[] | undefined
const listeners = new Set<() => void>()

function set(next: ConversationSummary[] | undefined) {
  // No longer in a group: nothing of it stays in memory (ADR 0192).
  if (next) for (const c of list ?? []) if (!next.some((n) => n.id === c.id)) forgetKeptOf(c.id)
  list = next
  listeners.forEach((l) => l())
}

// Two loads close together may be answered in the other order: an answer
// older than the one shown is left out.
let asked = 0
let shown = 0

export async function refreshConversations(load = listConversations) {
  const turn = ++asked
  try {
    const next = await load()
    if (turn < shown) return
    shown = turn
    set(next)
  } catch {
    // Offline for a moment: keep what we have; the next event reloads.
  }
}

const again = soon(() => void refreshConversations(), 300, 2000)

/** Several events in a row (a burst of messages) cause one reload. */
export const refreshSoon = again.call

// What the list shows changed. A block, here or on another device, closes a
// conversation; a deleted message counts no more; names change (ADR 0215).
const CHANGES = [
  'dm_created',
  'dm_deleted',
  'messages_gone',
  'conversation_changed',
  'friends_changed',
  'person_changed',
  'joined',
]

/** While signed in: keep the list current. Returns a stop function. */
export function followConversations(): () => void {
  void refreshConversations()
  const stop = onUserEvent((event, payload) => {
    // Read on another device (ADR 0195); read here, it counts none already.
    if (event === 'conversation_read') {
      const { conversation_id } = payload as { conversation_id: string }
      if (list?.some((c) => c.id === conversation_id && c.unread > 0)) refreshSoon()
    }
    if (CHANGES.includes(event)) refreshSoon()
  })
  return () => {
    stop()
    again.cancel()
    // One still on its way belongs to who was signed in.
    shown = asked + 1
    asked = shown
    set(undefined)
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useConversations = () => useSyncExternalStore(subscribe, () => list)

/** The list as it is now, outside React (search results name their conversation). */
export const conversationsNow = () => list

export const totalUnread = (conversations: ConversationSummary[] | undefined) =>
  (conversations ?? []).reduce((sum, c) => sum + c.unread, 0)

/** A group's name, or the other people's names. */
export function conversationTitle(c: ConversationSummary, currentUserId: string) {
  if (c.name) return c.name
  const others = c.members.filter((m) => m.id !== currentUserId)
  if (others.length === 0) return t('social.deletedUser')
  return others.map((m) => m.display_name).join(', ')
}
