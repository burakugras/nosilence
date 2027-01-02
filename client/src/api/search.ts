// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Message search on the server (ADR 0025, 0030). Screens use
 * `search/sources.ts`, not this file.
 */
import type { ChannelKind } from './communities'
import type { ConversationMessage } from './conversations'
import { request } from './http'
import type { Message } from './messages'

export type CommunityHit = Message & { channel: { id: string; name: string; kind?: ChannelKind } }
/** `next`: where the next page starts (`before`), null on the last one. */
export type SearchPage<T> = { results: T[]; has_more: boolean; next?: string | null }

/**
 * Messages in a community's text channels, newest first; `before` pages back.
 * They are end-to-end encrypted (ADR 0030): `q` carries only the filters
 * (`from:@`, `in:#`), the words go as fingerprints per key version.
 */
export const searchCommunity = (
  communityId: string,
  filters: string,
  tokens: Record<string, string[]>,
  before?: string,
) =>
  request<SearchPage<CommunityHit>>(`/api/communities/${communityId}/search`, {
    method: 'POST',
    body: { q: filters, tokens, ...(before ? { before } : {}) },
  })

/**
 * Messages in the user's conversations, newest first (ADR 0031): `filters`
 * as for a community, the words as fingerprints per conversation and key version.
 */
export const searchConversations = (
  filters: string,
  tokens: Record<string, Record<string, string[]>>,
  before?: string,
) =>
  request<SearchPage<ConversationMessage>>('/api/conversations/search', {
    method: 'POST',
    body: { q: filters, tokens, ...(before ? { before } : {}) },
  })
