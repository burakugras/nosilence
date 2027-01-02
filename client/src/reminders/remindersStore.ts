// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The user's reminders not yet due (ADR 0120), to mark their messages and
 * to show the time in "Remind me". They follow the user's other devices
 * through `reminders_changed`; one that fires (`reminder_due`) leaves.
 */
import { useSyncExternalStore } from 'react'
import { cancelReminder, listReminders, setReminder, type ReminderKind } from '../api/reminders'
import { atOnce } from '../data/atOnce'
import { onUserEvent } from '../gateway/userLive'

let pending = new Map<string, string>()
let version = 0
const listeners = new Set<() => void>()
const notify = () => {
  version++
  listeners.forEach((l) => l())
}

const keyOf = (kind: ReminderKind, id: string) => `${kind}:${id}`

export async function reloadReminders(load = listReminders) {
  try {
    const list = await load()
    pending = new Map(list.map((r) => [keyOf(r.kind, r.id), r.at]))
    notify()
  } catch {
    // Offline for a moment: keep what we have.
  }
}

/** While signed in: load now and whenever they change or one fires. */
export function followReminders(): () => void {
  void reloadReminders()
  const stop = onUserEvent((event) => {
    if (event === 'joined' || event === 'reminders_changed' || event === 'reminder_due')
      void reloadReminders()
  })
  return () => {
    stop()
    pending = new Map()
    notify()
  }
}

/**
 * Sets the reminder for `at`, or takes it off (`null`); shown at once, put
 * back if the server refuses.
 */
export async function changeReminder(
  kind: ReminderKind,
  id: string,
  at: Date | null,
  send = { set: setReminder, cancel: cancelReminder },
) {
  const key = keyOf(kind, id)
  await atOnce(`reminder:${key}`, {
    from: pending.get(key),
    to: at?.toISOString(),
    // Only this one: others may be set meanwhile.
    show: (when) => {
      pending = new Map(pending)
      if (when) pending.set(key, when)
      else pending.delete(key)
      notify()
    },
    save: () => (at ? send.set(kind, id, at.toISOString()) : send.cancel(kind, id)),
  })
}

/** When the user is to be reminded of a message, if they asked. */
export const reminderAt = (kind: ReminderKind, id: string) => pending.get(keyOf(kind, id))

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Re-renders when the reminders change; `reminderAt` then answers. */
export const useRemindersVersion = () => useSyncExternalStore(subscribe, () => version)
