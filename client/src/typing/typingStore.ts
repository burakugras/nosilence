// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/**
 * Who is typing where (ADR 0022): per text channel or conversation id, the
 * people whose last "typing" signal is under three seconds old. Nothing is
 * stored on the server; a sent message ends its author's entry at once.
 */
import { useSyncExternalStore } from 'react'
import { onUserEvent } from '../gateway/userLive'
import { isBlocked } from '../social/friendsStore'

/** How long someone shows as typing after their last signal. */
export const TYPING_SHOW_MS = 3000
/** How often a typing user sends a signal (well under TYPING_SHOW_MS). */
export const TYPING_SIGNAL_MS = 1500

type Entry = { name: string; timer: ReturnType<typeof setTimeout> }

const rooms = new Map<string, Map<string, Entry>>()
export type Typer = { id: string; name: string }

const snapshots = new Map<string, Typer[]>()
const listeners = new Set<() => void>()
const NONE: Typer[] = []

function changed(key: string) {
  const room = rooms.get(key)
  if (!room || room.size === 0) {
    rooms.delete(key)
    snapshots.delete(key)
  } else {
    snapshots.set(
      key,
      [...room.entries()].map(([id, e]) => ({ id, name: e.name })),
    )
  }
  listeners.forEach((l) => l())
}

/** A typing signal from `userId` in `key` (a channel or conversation id). */
export function noteTyping(key: string, userId: string, name: string) {
  // The people the user blocked never show (ADR 0019).
  if (isBlocked(userId)) return
  let room = rooms.get(key)
  if (!room) rooms.set(key, (room = new Map()))
  const old = room.get(userId)
  if (old) clearTimeout(old.timer)
  room.set(userId, { name, timer: setTimeout(() => stopTyping(key, userId), TYPING_SHOW_MS) })
  if (!old || old.name !== name) changed(key)
}

/** `userId` stopped typing in `key` (their message arrived, or the time ran out). */
export function stopTyping(key: string, userId: string) {
  const room = rooms.get(key)
  const entry = room?.get(userId)
  if (!room || !entry) return
  clearTimeout(entry.timer)
  room.delete(userId)
  changed(key)
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** The people typing in `key`, in the order they started. */
export const useTyping = (key: string | undefined) =>
  useSyncExternalStore(subscribe, () => (key && snapshots.get(key)) || NONE)

/** "Ayşe is typing…", "Ayşe and Cem are typing…", "Several people are typing…". */
export function typingText(names: string[]): string | null {
  if (names.length === 0) return null
  if (names.length === 1) return t('typing.isTyping', { value: names[0] })
  if (names.length === 2) return t('typing.andAreTyping', { value: names[0], value2: names[1] })
  if (names.length === 3)
    return t('typing.andAreTyping2', { value: names[0], value2: names[1], value3: names[2] })
  return t('typing.severalPeopleAreTyping')
}

/** While signed in: conversation typing signals from the user's own topic. */
export function followConversationTyping(): () => void {
  return onUserEvent((event, payload) => {
    const p = payload as {
      conversation_id?: string
      user_id?: string
      display_name?: string
      author?: { id: string } | null
    }
    if (!p?.conversation_id) return
    if (event === 'dm_typing' && p.user_id)
      noteTyping(p.conversation_id, p.user_id, p.display_name ?? '')
    if (event === 'dm_created' && p.author) stopTyping(p.conversation_id, p.author.id)
  })
}

/**
 * Lets `typed(send)` call `send` at most once every TYPING_SIGNAL_MS while the user types, and
 * not at all while `allowed()` says no (invisible, or the setting is off).
 */
export function typingSignal(allowed: () => boolean, now = () => Date.now()) {
  let last = -Infinity
  return {
    typed(send: () => void) {
      if (!allowed() || now() - last < TYPING_SIGNAL_MS) return
      last = now()
      send()
    },
    /** After sending: the next keystroke signals again right away. */
    reset() {
      last = -Infinity
    },
  }
}

/** Tests only. */
export function resetTypingForTests() {
  rooms.forEach((room) => room.forEach((e) => clearTimeout(e.timer)))
  rooms.clear()
  snapshots.clear()
  listeners.forEach((l) => l())
}
