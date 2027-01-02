// SPDX-License-Identifier: AGPL-3.0-only
import { request } from './http'
import type { InboxItem } from './inbox'

/** Where a message with a reminder is (ADR 0120), as saved messages name it. */
export type ReminderKind = 'channel' | 'conversation'

export type PendingReminder = { kind: ReminderKind; id: string; at: string }

export const listReminders = async () =>
  (await request<{ reminders: PendingReminder[] }>('/api/reminders')).reminders

/** The reminders not yet due, soonest first, as inbox items (ADR 0152). */
export const listUpcomingReminders = async () =>
  (await request<{ items: InboxItem[] }>('/api/reminders/upcoming')).items

/** Sets (or moves) the user's reminder on a message, for `at` (ISO 8601). */
export const setReminder = (kind: ReminderKind, id: string, at: string) =>
  request<void>('/api/reminders', { method: 'PUT', body: { kind, id, at }, once: true })

export const cancelReminder = (kind: ReminderKind, id: string) =>
  request<void>('/api/reminders', { method: 'DELETE', body: { kind, id }, once: true })

/** What `reminder_due` says (ADR 0120): the message, and where it is. */
export type ReminderDue =
  | {
      kind: 'channel'
      id: string
      community_id?: string
      community_name?: string
      channel_id?: string
      channel_name?: string
      channel_kind?: 'text' | 'voice'
      thread_id?: string | null
    }
  | { kind: 'conversation'; id: string; conversation_id?: string | null }
