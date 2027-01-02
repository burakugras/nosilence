// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The inbox (ADR 0049): whether its panel is open, and its badge: what came
 * since the user last looked. New items come live on the user's topic; on
 * opening, the user has looked (on every device).
 */
import { useSyncExternalStore } from 'react'
import { inboxCount, markInboxSeen } from '../api/inbox'
import { onUserEvent } from '../gateway/userLive'

let open = false
let count = 0
/** Grows when a new item comes while the panel is open: it loads again. */
let version = 0
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

const api = { inboxCount, markInboxSeen }

/** Tests only: other calls to the server. */
export function setInboxApiForTests(next: Partial<typeof api>) {
  Object.assign(api, next)
}

async function refresh() {
  try {
    count = open ? 0 : await api.inboxCount()
    notify()
  } catch {
    // Kept as it was; the next event or join tries again.
  }
}

function looked() {
  count = 0
  notify()
  void api.markInboxSeen().catch(() => undefined)
}

export function applyInboxEvent(event: string) {
  if (event === 'joined') void refresh()
  // Looked at (here or on another device): cleared at once, then counted
  // again, as the word may come after an item that is newer (ADR 0113).
  if (event === 'inbox_seen') {
    if (count !== 0) {
      count = 0
      notify()
    }
    void refresh()
  }
  // Something deleted may be one it counts (ADR 0215).
  if (event === 'messages_gone' && count > 0) void refresh()
  // Group chats turned on or off: counted again, the list loads again.
  if (event === 'inbox_changed') {
    version++
    void refresh()
  }
  if (event === 'inbox_new') {
    if (open) {
      version++
      looked()
    } else {
      count = Math.min(99, count + 1)
      notify()
    }
  }
}

onUserEvent(applyInboxEvent)

export function setInboxOpen(next: boolean) {
  if (open === next) return
  open = next
  if (open) looked()
  else notify()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const useInboxOpen = () => useSyncExternalStore(subscribe, () => open)
export const useInboxCount = () => useSyncExternalStore(subscribe, () => count)
export const useInboxVersion = () => useSyncExternalStore(subscribe, () => version)

/** Tests only. */
export function resetInboxForTests() {
  open = false
  count = 0
  version = 0
  notify()
}
