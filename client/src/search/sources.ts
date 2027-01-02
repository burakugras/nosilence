// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where the screens search (ADR 0025): a community's encrypted channels
 * through the blind index (ADR 0030), conversations by the server reading
 * their text until they are encrypted too. Both give the same shape.
 */
import { mentionable, mentionNamer } from '../communities/mentionNames'
import { searchCommunity, searchConversations } from '../api/search'
import { channelPlace } from '../communities/channelName'
import { openMessage, searchTokens } from '../keys/sealedMessages'
import { asMessage } from '../api/conversations'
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

export type HitPage = { hits: Hit[]; next: string | null }

/** One page of results, newest first; `before` is the `next` of the page before. */
export type SearchSource = (query: string, before?: string) => Promise<HitPage>

const NOTHING: HitPage = { hits: [], next: null }

/** Pages asked for in a row while none of their messages has the words. */
const MOST_IN_A_ROW = 5

/**
 * The next page with something in it. The server finds by fingerprints, which
 * long words share: a page may hold nothing once it is opened here, with what
 * was searched for on the one after (ADR 0214).
 */
async function withHits(
  page: (before?: string) => Promise<HitPage>,
  before?: string,
): Promise<HitPage> {
  let found = await page(before)
  for (let i = 1; i < MOST_IN_A_ROW && found.hits.length === 0 && found.next; i++)
    found = await page(found.next)
  return found
}

/**
 * A community's channels are end-to-end encrypted (ADR 0030): the words go
 * as keyed fingerprints matching the messages' blind index, and each result
 * is opened here. A fingerprint covers a word's first 12 letters, so results
 * are checked against the opened text.
 */
export const communitySource =
  (communityId: string, people = mentionable): SearchSource =>
  async (query, before) => {
    const terms = searchTerms(query)
    const filters = (query.match(FILTERS) ?? []).join(' ')
    const place = { kind: 'community' as const, id: communityId }
    const tokens = terms.length > 0 ? await searchTokens(place, terms) : {}
    // No key to fingerprint the words with (nothing sealed here yet): nothing
    // can match, so there is nothing to ask the server (ADR 0098).
    if (terms.length > 0 && Object.keys(tokens).length === 0) return NOTHING
    const name = mentionNamer(people)
    return withHits(async (from) => {
      const page = await searchCommunity(communityId, filters, tokens, from)
      const opened = await Promise.all(page.results.map((m) => openMessage(place, m)))
      const found = opened
        .map((m, i) => ({ m, channel: page.results[i].channel }))
        .filter(({ m }) => !m.locked && matches(m.text, terms))
      const texts = await Promise.all(
        found.map(({ m }) => name({ communityId }, m.text, m.mentions)),
      )
      return {
        hits: found.map(({ m, channel }, i) => ({
          id: m.id,
          text: texts[i],
          author: m.author,
          inserted_at: m.inserted_at,
          place: channelPlace(channel.name, channel.kind),
          href:
            `/c/${communityId}/${channel.id}?m=${m.id}` + (m.thread_id ? `&t=${m.thread_id}` : ''),
        })),
        next: page.next ?? null,
      }
    }, before)
  }

const FILTERS = /(^|\s)(from|in):\s*[@#]?[\p{L}\p{N}_.-]+/gu

/** Every searched word starts a word of the text. */
const matches = (text: string, terms: string[]) => {
  const words = fold(text).split(/[^\p{L}\p{N}]+/u)
  return terms.every((t) => words.some((w) => w.startsWith(t)))
}

/**
 * The user's conversations (ADR 0031): each has its own keys, so the words go
 * as fingerprints for every conversation in `ids`. `name` gives a
 * conversation's name as the list shows it.
 */
export const conversationsSource =
  (
    name: (conversationId: string) => string,
    ids: () => string[],
    people = mentionable,
  ): SearchSource =>
  async (query, before) => {
    const terms = searchTerms(query)
    const filters = (query.match(FILTERS) ?? []).join(' ')
    const tokens: Record<string, Record<string, string[]>> = {}
    if (terms.length > 0)
      await Promise.all(
        ids().map(async (id) => {
          const byVersion = await searchTokens({ kind: 'conversation', id }, terms).catch(
            () => ({}),
          )
          if (Object.keys(byVersion).length > 0) tokens[id] = byVersion
        }),
      )
    if (terms.length > 0 && Object.keys(tokens).length === 0) return NOTHING
    const named = mentionNamer(people)
    return withHits(async (from) => {
      const page = await searchConversations(filters, tokens, from)
      const opened = await Promise.all(
        page.results.map((m) =>
          openMessage({ kind: 'conversation', id: m.conversation_id }, asMessage(m)),
        ),
      )
      const found = opened.filter((m) => !m.locked && matches(m.text, terms))
      const texts = await Promise.all(
        found.map((m) => named({ conversationId: m.channel_id }, m.text, m.mentions)),
      )
      return {
        hits: found.map((m, i) => ({
          id: m.id,
          text: texts[i],
          author: m.author,
          inserted_at: m.inserted_at,
          place: name(m.channel_id),
          href: `/messages/${m.channel_id}?m=${m.id}`,
        })),
        next: page.next ?? null,
      }
    }, before)
  }
