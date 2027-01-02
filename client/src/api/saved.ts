// SPDX-License-Identifier: AGPL-3.0-only
import { request } from './http'
import type { ConversationMessage } from './conversations'
import type { Message } from './messages'

/** Where a saved message is (ADR 0043). */
export type SavedKind = 'channel' | 'conversation'

/** A saved message as the server sends it: sealed, with its place. */
export type SavedEntry =
  | {
      id: string
      saved_at: string
      kind: 'channel'
      community_id: string
      community_name: string | null
      channel_name: string
      channel_kind: 'text' | 'voice'
      message: Message
    }
  | { id: string; saved_at: string; kind: 'conversation'; message: ConversationMessage }

export const listSaved = (before?: string) =>
  request<{ saved: SavedEntry[]; next: string | null }>(
    `/api/saved${before ? `?before=${encodeURIComponent(before)}` : ''}`,
  )

export const listSavedIds = async () =>
  (await request<{ saved: { kind: SavedKind; id: string }[] }>('/api/saved/ids')).saved

export const setSaved = (kind: SavedKind, id: string, saved: boolean) =>
  request<void>('/api/saved', { method: 'PUT', body: { kind, id, saved }, once: true })
