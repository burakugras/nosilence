// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where the screens search (ADR 0025). Today the server reads the messages;
 * once text is end-to-end encrypted, a source that searches the device's own
 * copies takes their place with the same shape, and the screens stay as they are.
 */
import { searchCommunity, searchConversations } from '../api/search'
import type { Message } from '../api/messages'

export type Hit = {
  id: string
  text: string
  author: Message['author']
  inserted_at: string
  /** "#general", or the conversation's name. */
  place: string
  /** Opens the message: its channel or conversation, scrolled to it. */
  href: string
}

export type HitPage = { hits: Hit[]; hasMore: boolean }

/** One page of results, newest first; `before` is the last hit's id. */
export type SearchSource = (query: string, before?: string) => Promise<HitPage>

export const communitySource =
  (communityId: string): SearchSource =>
  async (query, before) => {
    const page = await searchCommunity(communityId, query, before)
    return {
      hits: page.results.map((m) => ({
        id: m.id,
        text: m.text,
        author: m.author,
        inserted_at: m.inserted_at,
        place: `#${m.channel.name}`,
        href: `/c/${communityId}/${m.channel.id}?m=${m.id}`,
      })),
      hasMore: page.has_more,
    }
  }

/** `name` gives a conversation's name as the list shows it. */
export const conversationsSource =
  (name: (conversationId: string) => string): SearchSource =>
  async (query, before) => {
    const page = await searchConversations(query, before)
    return {
      hits: page.results.map((m) => ({
        id: m.id,
        text: m.text,
        author: m.author,
        inserted_at: m.inserted_at,
        place: name(m.conversation_id),
        href: `/messages/${m.conversation_id}?m=${m.id}`,
      })),
      hasMore: page.has_more,
    }
  }
