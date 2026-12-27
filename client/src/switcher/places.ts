// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the quick switcher offers (ADR 0051): the user's communities and their
 * channels, conversations, and friends without a conversation yet. `#` keeps
 * only channels, `@` only people.
 */
import type { ConversationSummary } from '../api/conversations'
import type { Places } from '../api/places'
import type { Person } from '../api/social'
import { conversationTitle } from '../social/conversationsStore'
import { match } from './match'

export type Place = {
  /** The address it opens; a friend without a conversation has none yet. */
  key: string
  kind: 'community' | 'text' | 'voice' | 'direct' | 'group' | 'friend'
  name: string
  /** The community of a channel. */
  detail?: string
  unread: number
  mentions: number
  /** Someone to show a picture of (direct conversations and friends). */
  person?: Person
  communityId?: string
  /** The community's chosen colour, for its mark (ADR 0072, 0094). */
  color?: string | null
  /** Its picture's version (ADR 0159). */
  picture?: number | null
}

export type Ranked = Place & { hits: number[] }

export function buildPlaces(
  places: Places | undefined,
  conversations: ConversationSummary[] | undefined,
  friends: Person[],
  currentUserId: string,
): Place[] {
  const out: Place[] = []
  const names = new Map(places?.communities.map((c) => [c.id, c.name]))
  const styles = new Map(
    places?.communities.map((c) => [c.id, { color: c.color, picture: c.picture }]),
  )
  for (const c of places?.communities ?? []) {
    const own = places?.channels.filter((ch) => ch.community_id === c.id) ?? []
    out.push({
      key: `/c/${c.id}`,
      kind: 'community',
      name: c.name,
      unread: own.reduce((n, ch) => n + ch.unread, 0),
      mentions: own.reduce((n, ch) => n + ch.mentions, 0),
      communityId: c.id,
      color: c.color,
      picture: c.picture,
    })
  }
  for (const ch of places?.channels ?? [])
    out.push({
      key: `/c/${ch.community_id}/${ch.id}`,
      kind: ch.kind,
      name: ch.name,
      detail: names.get(ch.community_id),
      unread: ch.unread,
      mentions: ch.mentions,
      communityId: ch.community_id,
      ...styles.get(ch.community_id),
    })
  const talkedTo = new Set<string>()
  for (const c of conversations ?? []) {
    const other = c.kind === 'direct' ? c.members.find((m) => m.id !== currentUserId) : undefined
    if (other) talkedTo.add(other.id)
    out.push({
      key: `/messages/${c.id}`,
      kind: c.kind,
      name: conversationTitle(c, currentUserId),
      unread: c.unread,
      // A direct or group message is meant for the user, like a mention.
      mentions: c.unread,
      person: other,
    })
  }
  for (const f of friends)
    if (!talkedTo.has(f.id))
      out.push({
        key: `friend:${f.id}`,
        kind: 'friend',
        name: f.display_name,
        unread: 0,
        mentions: 0,
        person: f,
      })
  return out
}

/** What being in the community open now adds: more than a recent visit. */
const HERE = 45

const CHANNELS = new Set<Place['kind']>(['text', 'voice'])
const PEOPLE = new Set<Place['kind']>(['direct', 'group', 'friend'])

/**
 * The rows to show for what was typed. Nothing typed: unread places (mentions
 * first), then recent ones. Otherwise the best matches; recent and unread
 * places, and those in the community open now (`here`, ADR 0094), win a tie.
 */
export function rankPlaces(
  all: Place[],
  typed: string,
  recent: string[],
  limit = 20,
  here?: string,
): Ranked[] {
  let query = typed.trimStart()
  let pool = all
  if (query.startsWith('#')) {
    pool = all.filter((p) => CHANNELS.has(p.kind))
    query = query.slice(1)
  } else if (query.startsWith('@')) {
    pool = all.filter((p) => PEOPLE.has(p.kind))
    query = query.slice(1)
  }
  const since = (key: string) => {
    const i = recent.indexOf(key)
    return i < 0 ? 0 : 40 - i * 3
  }

  if (!query.trim()) {
    const unread = pool
      .filter((p) => p.unread > 0 && p.kind !== 'community')
      .sort((a, b) => b.mentions - a.mentions || b.unread - a.unread)
      .slice(0, 5)
    const shown = new Set(unread.map((p) => p.key))
    const byKey = new Map(pool.map((p) => [p.key, p]))
    const last = recent
      .map((k) => byKey.get(k))
      .filter((p): p is Place => !!p && !shown.has(p.key))
      .slice(0, 8)
    return [...unread, ...last].map((p) => ({ ...p, hits: [] }))
  }

  const ranked: (Ranked & { score: number })[] = []
  for (const p of pool) {
    const m = match(query, p.name)
    if (m)
      ranked.push({
        ...p,
        hits: m.hits,
        score:
          m.score +
          since(p.key) +
          (p.mentions > 0 ? 10 : p.unread > 0 ? 5 : 0) +
          (here && p.communityId === here ? HERE : 0),
      })
  }
  return ranked
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((p) => {
      const { score, ...place } = p
      void score
      return place
    })
}
