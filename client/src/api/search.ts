// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Message search on the server (ADR 0025). Screens use `search/sources.ts`,
 * not this file: once text is end-to-end encrypted, search moves to the
 * device behind the same functions.
 */
import type { ConversationMessage } from './conversations'
import { request } from './http'
import type { Message } from './messages'

export type CommunityHit = Message & { channel: { id: string; name: string } }
export type SearchPage<T> = { results: T[]; has_more: boolean }

const query = (q: string, before?: string) =>
  `?q=${encodeURIComponent(q)}` + (before ? `&before=${encodeURIComponent(before)}` : '')

/** Messages in a community's text channels, newest first; `before` pages back. */
export const searchCommunity = (communityId: string, q: string, before?: string) =>
  request<SearchPage<CommunityHit>>(`/api/communities/${communityId}/search${query(q, before)}`)

/** Messages in the user's conversations, newest first. */
export const searchConversations = (q: string, before?: string) =>
  request<SearchPage<ConversationMessage>>(`/api/conversations/search${query(q, before)}`)
