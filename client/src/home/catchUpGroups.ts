// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Catch up (ADR 0056): what happened while the user was away, as groups, one
 * per place: mentions first, then direct messages, friends talking in voice,
 * events starting soon, and channels with new messages.
 */
import type { ConversationSummary } from '../api/conversations'
import type { UpcomingEvent } from '../api/events'
import type { Places } from '../api/places'
import type { Person } from '../api/social'
import type { ActiveChannel, FriendVoice } from '../presence/friendsActivity'
import type { FriendPresence } from '../presence/friendsPresence'
import { liveStatusText, STATUS_LABEL, type Status } from '../presence/status'

export type Filter = 'all' | 'mentions' | 'messages' | 'voice' | 'events'

export const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'mentions', label: 'Mentions' },
  { id: 'messages', label: 'Messages' },
  { id: 'voice', label: 'Voice' },
  { id: 'events', label: 'Events' },
]

/** Where a group's messages are, to open their newest and mark them read. */
export type Source =
  | { kind: 'channel'; communityId: string; channelId: string }
  | { kind: 'conversation'; conversationId: string }

export type Group = {
  key: string
  filter: Exclude<Filter, 'all'>
  /** The tag on the card: MENTION, DM, NEW, LIVE, EVENT. */
  tag: string
  title: string
  meta: string
  href: string
  /** Messages behind it (mentions and messages only). */
  source?: Source
  /** A voice channel to join (voice only). */
  voice?: { communityId: string; channelId: string; who: string }
  /** The event's own text (events only). */
  note?: string
  /** For the summary: how many new messages. */
  count: number
  /** An event further off than "soon": only under the Events filter. */
  later?: boolean
}

/** How soon an event counts as "starting soon". */
const SOON_MS = 3 * 60 * 60 * 1000

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function catchUpGroups(input: {
  places?: Places
  conversations?: ConversationSummary[]
  voice: ActiveChannel[]
  events?: UpcomingEvent[]
  currentUserId: string
  /** The open channel's own name for a person (conversations). */
  title: (c: ConversationSummary) => string
  now?: number
  /** Groups the user already marked read here. */
  dismissed?: ReadonlySet<string>
}): Group[] {
  const now = input.now ?? Date.now()
  const communityName = new Map((input.places?.communities ?? []).map((c) => [c.id, c.name]))
  const mentions: Group[] = []
  const channels: Group[] = []
  for (const ch of input.places?.channels ?? []) {
    if (ch.unread <= 0 && ch.mentions <= 0) continue
    const name = ch.kind === 'text' ? `# ${ch.name}` : `${ch.name} chat`
    const community = communityName.get(ch.community_id) ?? ''
    const group: Group = {
      key: `channel:${ch.id}`,
      filter: ch.mentions > 0 ? 'mentions' : 'messages',
      tag: ch.mentions > 0 ? 'Mention' : 'New',
      title: name,
      meta: `${community} · ${plural(Math.max(ch.unread, ch.mentions), 'new message', 'new messages')}`,
      href: `/c/${ch.community_id}/${ch.id}`,
      source: { kind: 'channel', communityId: ch.community_id, channelId: ch.id },
      count: Math.max(ch.unread, ch.mentions),
    }
    ;(ch.mentions > 0 ? mentions : channels).push(group)
  }
  const direct: Group[] = (input.conversations ?? [])
    .filter((c) => c.unread > 0)
    .sort((a, b) => (b.last_message_at ?? '').localeCompare(a.last_message_at ?? ''))
    .map((c) => ({
      key: `conversation:${c.id}`,
      filter: 'messages',
      tag: c.kind === 'group' ? 'Group' : 'DM',
      title: input.title(c),
      meta: `${c.kind === 'group' ? 'Group chat' : 'Direct message'} · ${plural(c.unread, 'new message', 'new messages')}`,
      href: `/messages/${c.id}`,
      source: { kind: 'conversation', conversationId: c.id },
      count: c.unread,
    }))
  const voice: Group[] = input.voice.map((v) => ({
    key: `voice:${v.channel_id}`,
    filter: 'voice',
    tag: 'Live',
    title: v.channel_name,
    meta: `${v.community_name} · ${plural(v.people.length, 'person', 'people')} talking`,
    href: `/c/${v.community_id}/${v.channel_id}`,
    voice: {
      communityId: v.community_id,
      channelId: v.channel_id,
      // The friends' names (`friends` holds their ids, in name order).
      who: names(v.friends.map((id) => v.people.find((p) => p.id === id)?.display_name ?? '')),
    },
    count: 0,
  }))
  // Every upcoming event is under Events; "All" keeps the ones on or soon.
  const events: Group[] = (input.events ?? []).map((e) => {
    const later = e.status !== 'live' && new Date(e.starts_at).getTime() - now > SOON_MS
    return {
      key: `event:${e.id}`,
      filter: 'events',
      tag: 'Event',
      title: e.title,
      meta: `${e.community_name}${e.channel_name ? ` · ${e.channel_name}` : ''}`,
      href: `/c/${e.community_id}`,
      note: e.status === 'live' ? 'Happening now.' : `Starts ${startsAt(e.starts_at, now)}.`,
      count: 0,
      later,
    } satisfies Group
  })
  channels.sort((a, b) => b.count - a.count)
  return [...mentions, ...direct, ...voice, ...events, ...channels].filter(
    (g) => !input.dismissed?.has(g.key),
  )
}

const clock = (at: string) =>
  new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })

/** "at 21:00" today, else "Fri 12 Dec at 21:00". */
function startsAt(at: string, now: number) {
  const day = (t: Date) => t.toDateString()
  if (day(new Date(at)) === day(new Date(now))) return `at ${clock(at)}`
  const date = new Date(at).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
  return `${date} at ${clock(at)}`
}

/** "Mert", "Mert and Can", "Mert, Can and 2 more". */
export function names(list: string[]) {
  if (list.length <= 1) return list[0] ?? ''
  if (list.length === 2) return `${list[0]} and ${list[1]}`
  return `${list[0]}, ${list[1]} and ${list.length - 2} more`
}

/** The line under the greeting: how much is new, and where. */
export function summary(groups: Group[], awayMs?: number) {
  const messages = groups.reduce((n, g) => n + g.count, 0)
  const places = groups.filter((g) => g.count > 0).length
  const away = awayMs && awayMs >= 10 * 60 * 1000 ? `Away for ${duration(awayMs)} · ` : ''
  if (messages === 0) return `${away}You are all caught up.`
  return `${away}${plural(messages, 'new message', 'new messages')} in ${plural(places, 'place', 'places')}`
}

export function duration(ms: number) {
  const minutes = Math.round(ms / 60000)
  if (minutes < 60) return plural(minutes, 'minute', 'minutes')
  const hours = Math.round(minutes / 60)
  if (hours < 48) return plural(hours, 'hour', 'hours')
  return plural(Math.round(hours / 24), 'day', 'days')
}

/** What one friend is doing, for Home's Activity panel. */
export type Doing = {
  id: string
  name: string
  avatar?: number | null
  status: Status
  /** "Talking in General", "Sharing their screen in Raid", a status text, or the status. */
  what: string
  /** The community, for a voice channel. */
  where?: string
  href?: string
}

const RANK: Record<Status, number> = { online: 0, dnd: 1, idle: 2, offline: 3 }

/**
 * Friends who are around, and what each is doing: in a voice channel first
 * (sharing a screen, or talking), then a status text they set, else the
 * status itself.
 */
export function friendsDoing(
  friends: Person[],
  presence: ReadonlyMap<string, FriendPresence>,
  activity: ReadonlyMap<string, FriendVoice[]>,
  now = Date.now(),
): Doing[] {
  const rows: Doing[] = []
  for (const f of friends) {
    const p = presence.get(f.id)
    const voice = activity.get(f.id)?.[0]
    if (!p && !voice) continue
    const status = p?.status ?? 'online'
    const base = { id: f.id, name: f.display_name, avatar: f.avatar, status }
    if (voice) {
      rows.push({
        ...base,
        what: `${voice.live ? 'Sharing their screen in' : 'Talking in'} ${voice.channel_name}`,
        where: voice.community_name,
        href: `/c/${voice.community_id}/${voice.channel_id}`,
      })
    } else {
      const text = p ? liveStatusText(p.status_text, p.status_expires_at, now) : null
      rows.push({ ...base, what: text ?? STATUS_LABEL[status] })
    }
  }
  return rows.sort(
    (a, b) =>
      Number(!a.href) - Number(!b.href) ||
      RANK[a.status] - RANK[b.status] ||
      a.name.localeCompare(b.name),
  )
}
