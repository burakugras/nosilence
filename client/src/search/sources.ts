// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where the screens search (ADR 0025): a community's encrypted channels
 * through the blind index (ADR 0030), conversations by the server reading
 * their text until they are encrypted too. Both give the same shape.
 */
import { searchCommunity, searchConversations } from '../api/search'
import { openMessage, searchTokens } from '../keys/channelMessages'
import { fold, searchTerms } from './terms'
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

/**
 * A community's channels are end-to-end encrypted (ADR 0030): the words go
 * as keyed fingerprints matching the messages' blind index, and each result
 * is opened here. A fingerprint covers a word's first 12 letters, so results
 * are checked against the opened text.
 */
export const communitySource =
  (communityId: string): SearchSource =>
  async (query, before) => {
    const terms = searchTerms(query)
    const filters = (query.match(FILTERS) ?? []).join(' ')
    const tokens = terms.length > 0 ? await searchTokens(communityId, terms) : {}
    const page = await searchCommunity(communityId, filters, tokens, before)
    const opened = await Promise.all(page.results.map((m) => openMessage(communityId, m)))
    return {
      hits: opened
        .map((m, i) => ({ m, channel: page.results[i].channel }))
        .filter(({ m }) => !m.locked && matches(m.text, terms))
        .map(({ m, channel }) => ({
          id: m.id,
          text: m.text,
          author: m.author,
          inserted_at: m.inserted_at,
          place: `#${channel.name}`,
          href: `/c/${communityId}/${channel.id}?m=${m.id}`,
        })),
      hasMore: page.has_more,
    }
  }

const FILTERS = /(^|\s)(from|in):\s*[@#]?[\p{L}\p{N}_.-]+/gu

/** Every searched word starts a word of the text. */
const matches = (text: string, terms: string[]) => {
  const words = fold(text).split(/[^\p{L}\p{N}]+/u)
  return terms.every((t) => words.some((w) => w.startsWith(t)))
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
