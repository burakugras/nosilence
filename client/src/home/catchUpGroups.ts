// SPDX-License-Identifier: AGPL-3.0-only
import { currentLanguage, t } from '../i18n'
import { DATE_LOCALES } from '../i18n/languages'
import { shownName } from '../communities/channelName'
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
import { liveStatusText, statusLabel, type Status } from '../presence/status'

export type Filter = 'all' | 'mentions' | 'messages' | 'voice' | 'events'

/** The filters; each is named by `home.filter_<id>`. */
export const FILTERS: Filter[] = ['all', 'mentions', 'messages', 'voice', 'events']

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
  voice?: { communityId: string; channelId: string; who: string; friends: number }
  /** The event's own text (events only). */
  note?: string
  /** What the card shows at its start: the community's mark, or the person
      in a direct message (ADR 0087). Groups keep the plain shape. */
  mark?: { community: string } | { person: { id: string; name: string; avatar?: number | null } }
  /** For the summary: how many new messages. */
  count: number
  /** An event further off than "soon": only under the Events filter. */
  later?: boolean
}

/** How soon an event counts as "starting soon". */
const SOON_MS = 3 * 60 * 60 * 1000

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
    const name = ch.kind === 'text' ? `# ${ch.name}` : t('home.channelChat', { name: ch.name })
    const community = communityName.get(ch.community_id) ?? ''
    const group: Group = {
      key: `channel:${ch.id}`,
      filter: ch.mentions > 0 ? 'mentions' : 'messages',
      tag: ch.mentions > 0 ? t('home.mention') : t('home.new'),
      title: name,
      meta: `${community} · ${t('home.newMessages', { count: Math.max(ch.unread, ch.mentions) })}`,
      href: `/c/${ch.community_id}/${ch.id}`,
      source: { kind: 'channel', communityId: ch.community_id, channelId: ch.id },
      mark: { community: ch.community_id },
      count: Math.max(ch.unread, ch.mentions),
    }
    ;(ch.mentions > 0 ? mentions : channels).push(group)
  }
  const direct: Group[] = (input.conversations ?? [])
    .filter((c) => c.unread > 0)
    .sort((a, b) => (b.last_message_at ?? '').localeCompare(a.last_message_at ?? ''))
    .map((c) => {
      const other =
        c.kind === 'direct' ? c.members.find((m) => m.id !== input.currentUserId) : undefined
      return {
        key: `conversation:${c.id}`,
        filter: 'messages',
        tag: c.kind === 'group' ? t('home.group') : t('home.dm'),
        title: input.title(c),
        meta: `${c.kind === 'group' ? t('home.groupChat') : t('home.directMessage')} · ${t('home.newMessages', { count: c.unread })}`,
        href: `/messages/${c.id}`,
        source: { kind: 'conversation', conversationId: c.id },
        mark: other
          ? { person: { id: other.id, name: other.display_name, avatar: other.avatar } }
          : undefined,
        count: c.unread,
      } satisfies Group
    })
  const voice: Group[] = input.voice.map((v) => ({
    key: `voice:${v.channel_id}`,
    filter: 'voice',
    tag: t('home.live'),
    title: shownName(v.channel_name),
    meta: `${v.community_name} · ${t('home.peopleTalking', { count: v.people.length })}`,
    href: `/c/${v.community_id}/${v.channel_id}`,
    mark: { community: v.community_id },
    voice: {
      communityId: v.community_id,
      channelId: v.channel_id,
      // The friends' names (`friends` holds their ids, in name order).
      who: names(v.friends.map((id) => v.people.find((p) => p.id === id)?.display_name ?? '')),
      friends: v.friends.length,
    },
    count: 0,
  }))
  // Every upcoming event is under Events; "All" keeps the ones on or soon.
  const events: Group[] = (input.events ?? []).map((e) => {
    const later = e.status !== 'live' && new Date(e.starts_at).getTime() - now > SOON_MS
    return {
      key: `event:${e.id}`,
      filter: 'events',
      tag: t('home.event'),
      title: e.title,
      meta: `${e.community_name}${e.channel_name ? ` · ${shownName(e.channel_name)}` : ''}`,
      href: `/c/${e.community_id}`,
      mark: { community: e.community_id },
      note:
        e.status === 'live'
          ? t('home.happeningNow')
          : t('home.starts', { value: startsAt(e.starts_at, now) }),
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
  new Date(at).toLocaleTimeString(DATE_LOCALES[currentLanguage()], {
    hour: '2-digit',
    minute: '2-digit',
  })

/** "at 21:00" today, else "Fri 12 Dec at 21:00". */
function startsAt(at: string, now: number) {
  const day = (t: Date) => t.toDateString()
  if (day(new Date(at)) === day(new Date(now))) return t('home.atTime', { time: clock(at) })
  const date = new Date(at).toLocaleDateString(DATE_LOCALES[currentLanguage()], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
  return t('home.dateAtTime', { date, time: clock(at) })
}

/** "Mert", "Mert and Can", "Mert, Can and 2 more". */
export function names(list: string[]) {
  if (list.length <= 1) return list[0] ?? ''
  if (list.length === 2) return t('home.twoNames', { first: list[0], second: list[1] })
  return t('home.namesAndMore', { first: list[0], second: list[1], count: list.length - 2 })
}

/** The line under the greeting: how much is new, and where. */
export function summary(groups: Group[], awayMs?: number) {
  const messages = groups.reduce((n, g) => n + g.count, 0)
  const places = groups.filter((g) => g.count > 0).length
  const away =
    awayMs && awayMs >= 10 * 60 * 1000 ? t('home.awayFor', { value: duration(awayMs) }) : ''
  if (messages === 0) return t('home.youAreAllCaughtUp2', { away })
  return (
    away +
    t('home.messagesInPlaces', {
      messages: t('home.newMessages', { count: messages }),
      places: t('home.places', { count: places }),
    })
  )
}

export function duration(ms: number) {
  const minutes = Math.round(ms / 60000)
  if (minutes < 60) return t('home.minutes', { count: minutes })
  const hours = Math.round(minutes / 60)
  if (hours < 48) return t('home.hours', { count: hours })
  return t('home.days', { count: Math.round(hours / 24) })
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
        what: voice.live
          ? t('home.sharingIn', { channel: shownName(voice.channel_name) })
          : t('home.talkingIn', { channel: shownName(voice.channel_name) }),
        where: voice.community_name,
        href: `/c/${voice.community_id}/${voice.channel_id}`,
      })
    } else {
      const text = p ? liveStatusText(p.status_text, p.status_expires_at, now) : null
      rows.push({ ...base, what: text ?? statusLabel(status) })
    }
  }
  return rows.sort(
    (a, b) =>
      Number(!a.href) - Number(!b.href) ||
      RANK[a.status] - RANK[b.status] ||
      a.name.localeCompare(b.name),
  )
}
