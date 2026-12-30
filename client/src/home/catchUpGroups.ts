// SPDX-License-Identifier: AGPL-3.0-only
import { serverNow } from '../data/clock'
import { t } from '../i18n'
import { shownName } from '../communities/channelName'
/**
 * Catch up (ADR 0056, 0168): what Home shows. The places with new messages
 * (mentions first, then direct messages, then channels), the places the user
 * was in last, the voice rooms, and what each friend is doing.
 */
import type { ConversationSummary } from '../api/conversations'
import type { Places } from '../api/places'
import type { Person } from '../api/social'
import type { ActiveChannel, FriendVoice, VoicePerson } from '../presence/friendsActivity'
import type { FriendPresence } from '../presence/friendsPresence'
import { liveStatusText, statusLabel, type Status } from '../presence/status'

/** Where a group's messages are, to open their newest and mark them read. */
export type Source =
  | { kind: 'channel'; communityId: string; channelId: string }
  | { kind: 'conversation'; conversationId: string }

export type Group = {
  key: string
  title: string
  /** The community, or what kind of conversation it is. */
  place: string
  href: string
  source: Source
  /** What the row shows at its start: the community's mark, or the person
      in a direct message (ADR 0087). Groups keep the plain shape. */
  mark?: { community: string } | { person: { id: string; name: string; avatar?: number | null } }
  /** How many new messages, and how many of them name the user. */
  count: number
  mentions: number
}

type Input = {
  places?: Places
  conversations?: ConversationSummary[]
  currentUserId: string
  /** The open channel's own name for a person (conversations). */
  title: (c: ConversationSummary) => string
}

/** Every text place the user has, new messages or not. */
function textPlaces(input: Input) {
  const communityName = new Map((input.places?.communities ?? []).map((c) => [c.id, c.name]))
  const channels = (input.places?.channels ?? []).map((ch): Group => ({
    key: `channel:${ch.id}`,
    title: ch.kind === 'text' ? `# ${ch.name}` : t('home.channelChat', { name: ch.name }),
    place: communityName.get(ch.community_id) ?? '',
    href: `/c/${ch.community_id}/${ch.id}`,
    source: { kind: 'channel', communityId: ch.community_id, channelId: ch.id },
    mark: { community: ch.community_id },
    count: Math.max(ch.unread, ch.mentions),
    mentions: ch.mentions,
  }))
  const conversations = [...(input.conversations ?? [])]
    .sort((a, b) => (b.last_message_at ?? '').localeCompare(a.last_message_at ?? ''))
    .map((c): Group => {
      const other =
        c.kind === 'direct' ? c.members.find((m) => m.id !== input.currentUserId) : undefined
      return {
        key: `conversation:${c.id}`,
        title: input.title(c),
        place: c.kind === 'group' ? t('home.groupChat') : t('home.directMessage'),
        href: `/messages/${c.id}`,
        source: { kind: 'conversation', conversationId: c.id },
        mark: other
          ? { person: { id: other.id, name: other.display_name, avatar: other.avatar } }
          : undefined,
        count: c.unread,
        mentions: 0,
      }
    })
  return { channels, conversations }
}

/** Places with new messages: mentions, direct messages, then the busiest channels. */
export function catchUpGroups(
  input: Input & {
    /** Groups the user already marked read here. */
    dismissed?: ReadonlySet<string>
  },
): Group[] {
  const { channels, conversations } = textPlaces(input)
  const fresh = channels.filter((c) => c.count > 0)
  return [
    ...fresh.filter((c) => c.mentions > 0),
    ...conversations.filter((c) => c.count > 0),
    ...fresh.filter((c) => c.mentions === 0).sort((a, b) => b.count - a.count),
  ].filter((g) => !input.dismissed?.has(g.key))
}

/** How many places "where you left off" lists. */
const LAST_PLACES = 3

/**
 * Where the user was last (ADR 0168), for when nothing is new: `visited` are
 * the addresses this device keeps, newest first (ADR 0051); conversations with
 * messages fill the rest.
 */
export function lastPlaces(input: Input & { visited: string[] }): Group[] {
  const { channels, conversations } = textPlaces(input)
  const text = new Set(
    (input.places?.channels ?? []).filter((c) => c.kind === 'text').map((c) => `channel:${c.id}`),
  )
  const talked = new Set(
    (input.conversations ?? []).filter((c) => c.last_message_at).map((c) => `conversation:${c.id}`),
  )
  const all = [
    ...channels.filter((c) => text.has(c.key)),
    ...conversations.filter((c) => talked.has(c.key)),
  ]
  const been = input.visited.flatMap((href) => all.find((g) => g.href === href) ?? [])
  return [...new Set([...been, ...all.filter((g) => talked.has(g.key))])].slice(0, LAST_PLACES)
}

/** A voice room on Home. */
export type Room = {
  communityId: string
  channelId: string
  name: string
  community: string
  /** Who is there; nobody when no friend is, as the server then says nothing. */
  people: VoicePerson[]
  /** Friends sharing their screen, by name. */
  sharing: string[]
}

/** With fewer rooms in use than this, quiet ones take the free places. */
const ROOMS = 2

/** The rooms friends are in, the busiest first; then quiet ones, one a community. */
export function roomsOf(voice: ActiveChannel[], places?: Places): Room[] {
  const used: Room[] = voice.map((v) => ({
    communityId: v.community_id,
    channelId: v.channel_id,
    name: shownName(v.channel_name),
    community: v.community_name,
    people: v.people,
    sharing: v.live.flatMap((id) => v.people.find((p) => p.id === id)?.display_name ?? []),
  }))
  const quiet = (places?.communities ?? []).flatMap((c): Room[] => {
    const room = places!.channels.find(
      (ch) =>
        ch.kind === 'voice' && ch.community_id === c.id && !used.some((u) => u.channelId === ch.id),
    )
    if (!room) return []
    return [
      {
        communityId: c.id,
        channelId: room.id,
        name: room.name,
        community: c.name,
        people: [],
        sharing: [],
      },
    ]
  })
  return [...used, ...quiet.slice(0, Math.max(0, ROOMS - used.length))]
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
  now = serverNow(),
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
