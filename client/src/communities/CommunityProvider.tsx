// SPDX-License-Identifier: AGPL-3.0-only
import { isRefusal } from '../api/http'
import { reloadCommunitySounds } from '../soundboard/communitySounds'
import { filteredWord, noteWordFilter } from '../automod/wordFilter'
import { reportMessage } from '../api/reports'
import { isBlocked } from '../social/friendsStore'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  getCommunity,
  listMembers,
  type Category,
  type Channel,
  type CommunitySummary,
  type Member,
} from '../api/communities'
import { useCommunityLive } from '../gateway/useCommunityLive'
import { useUserEvents } from '../gateway/userLive'
import { rememberAvatars } from '../ui/avatars'
import { forgetKeptOf, keep, recall } from '../data/memoryCache'
import { CommunityContext, type CommunityView } from './communityContext'
import {
  dropCommunity,
  openChannelId as channelOnScreen,
  setCommunityUnread,
  setOpenChannel,
  leftCommunity,
  type ChannelRead,
} from './communityList'
import { channelCounts } from './counted'
import { latestOnly, STALE } from './latestOnly'
import { inReadersLanguage } from './channelName'
import { forgetGoneChannels, noteInKept, readyInTurn, worthReadying } from './readyChannels'
import { channelLevel } from '../notifications/levels'
import { useLanguage } from '../i18n'
import { keepCounts, showCounts } from '../sidebarPins/pinsStore'
import { reloadCustomEmoji, useCustomEmoji } from './customEmoji'
import { StickerContext } from './stickerContext'
import { reloadStickers, useStickers } from './stickers'
import { CustomEmojiContext } from './customEmojiContext'

type Loaded = { community: CommunitySummary; categories?: Category[]; channels: Channel[] }
/** A community as the user last saw it (ADR 0080). */
type KeptCommunity = {
  data: Loaded
  members?: Member[]
  unread: Record<string, number>
  mentions: Record<string, number>
}

/** How long the members column waits for who is online before showing everyone. */
const PRESENCE_WAIT_MS = 1500

/**
 * Loads one community and keeps it live for its three columns. `null` while it
 * loads (`loading`) or when it does not exist or the user was removed
 * (`notFound`, given the community's name when the user was removed from it
 * while it was open, ADR 0105). `failed` when nothing was heard of it: one that
 * is open stays as it is then (ADR 0185).
 */
export function CommunityProvider({
  communityId,
  channelId,
  currentUserId,
  loading,
  notFound,
  failed,
  children,
}: {
  communityId: string
  /** The text channel in the address, if any (else the first). */
  channelId?: string
  currentUserId: string
  loading: ReactNode
  notFound: (left?: string) => ReactNode
  failed: (again: () => void) => ReactNode
  children: ReactNode
}) {
  // Back to a community seen before: it shows as it was at once, and loads
  // again behind it (ADR 0080).
  const [last] = useState(() => recall<KeptCommunity>(`community:${communityId}`))
  const [kept, setData] = useState<Loaded | null | undefined>(last?.data)
  // The language can change while the community is open: its starting names
  // follow at once, not on the next load (ADR 0157).
  const language = useLanguage()
  const data = useMemo(
    () =>
      kept && {
        ...kept,
        categories: kept.categories && inReadersLanguage(kept.categories),
        channels: inReadersLanguage(kept.channels),
      },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kept, language],
  )
  const [members, setMembers] = useState<Member[]>(last?.members ?? [])
  const [membersLoaded, setMembersLoaded] = useState(last?.members !== undefined)
  // If the live connection does not come, show the members anyway after a moment.
  const [presenceLate, setPresenceLate] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setPresenceLate(true), PRESENCE_WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [])
  const [membersKey, setMembersKey] = useState(0)
  const [ownershipKey, setOwnershipKey] = useState(0)
  // Unread messages per text channel (ADR 0010): from the server on load, then
  // counted live for the other channels; the open channel reports its own.
  const [unread, setUnread] = useState<Record<string, number>>(last?.unread ?? {})
  // Unread messages that mention the user, per text channel (ADR 0018).
  const [mentions, setMentions] = useState<Record<string, number>>(last?.mentions ?? {})
  useEffect(() => {
    if (data)
      keep<KeptCommunity>(`community:${communityId}`, {
        data,
        members: membersLoaded ? members : undefined,
        unread,
        mentions,
      })
  }, [communityId, data, members, membersLoaded, unread, mentions])

  // Several reloads can overlap (a change and its live event): only the
  // latest one asked for counts, so an older answer never undoes a newer one.
  const [load] = useState(() => latestOnly(getCommunity))
  const [nextNumber] = useState(() => {
    let last = 0
    return () => ++last
  })
  const [shown, setShown] = useState(0)
  const [counts] = useState(channelCounts)
  const [unheard, setUnheard] = useState(false)
  const reload = useCallback(() => {
    const number = nextNumber()
    const counting = counts.load()
    load(communityId)
      .then((loaded) => {
        if (loaded === STALE) return
        setUnheard(false)
        setData(loaded)
        setShown(number)
        forgetGoneChannels(communityId, loaded.channels)
        noteWordFilter(communityId, loaded.community.word_filter ?? null)
        // The open channel keeps its own count: it is being read, and the
        // server may not have heard that yet.
        const open = channelOnScreen()
        const now = counting.answered(loaded.channels)
        setUnread((was) => (open ? { ...now.unread, [open]: was[open] ?? 0 } : now.unread))
        setMentions(now.mentions)
      })
      .catch((e: unknown) => {
        if (!isRefusal(e)) return setUnheard(true)
        setData(null)
        forgetKeptOf(communityId)
      })
      .finally(counting.done)
    return number
  }, [communityId, load, nextNumber, counts])
  useEffect(() => {
    reload()
  }, [reload])

  useEffect(() => {
    listMembers(communityId)
      .then(setMembers)
      // Those shown stay; the next load asks again.
      .catch(() => {})
      .finally(() => setMembersLoaded(true))
  }, [communityId, membersKey])

  // Removed from the community, or it was deleted: it leaves the list at once,
  // and the page says which community it was (ADR 0105).
  const [left, setLeft] = useState<string>()
  const name = data?.community.name
  const onRemoved = useCallback(() => {
    setLeft(name)
    setData(null)
    forgetKeptOf(communityId)
    dropCommunity(communityId)
  }, [name, communityId])
  const live = useCommunityLive(communityId, onRemoved)
  const { subscribe, joins } = live
  // What happened before the connection opened, on arriving here or after it
  // was lost, came as no event: new messages, channels, the order (ADR 0156).
  useEffect(() => {
    if (joins === 0) return
    reload()
    setMembersKey((k) => k + 1)
  }, [joins, reload])

  // Any channel's messages can be open (a voice channel's chat, ADR 0037);
  // without one in the address, the first text channel.
  const channels = data?.channels ?? []
  // No channel in the address: the lobby (ADR 0055), nothing open.
  const openChannelId = channels.some((c) => c.id === channelId) ? channelId : undefined

  useEffect(() => {
    setOpenChannel(openChannelId)
    if (openChannelId) counts.opened(openChannelId)
    return () => setOpenChannel(undefined)
  }, [openChannelId, counts])

  // Channels likely to be opened next are made ready (ADR 0192), once the live
  // connection tells what changes in them, and again after it was lost.
  const readyIds = useRef<() => string[]>(() => [])
  useEffect(() => {
    readyIds.current = () =>
      worthReadying(
        channels.filter((c) => c.id !== openChannelId),
        unread,
        mentions,
        (id) => channelLevel(communityId, id) === 'none',
      )
  })
  const hasChannels = channels.length > 0
  useEffect(() => {
    if (joins > 0 && hasChannels) return readyInTurn(communityId, () => readyIds.current())
  }, [communityId, joins, hasChannels])

  // The open channel's mentions are on screen: they never count while it is
  // open (even if a reload brings the server's count back), and stay cleared
  // after leaving it.
  useEffect(() => {
    if (!openChannelId) return
    return () => setMentions((m) => (m[openChannelId] ? { ...m, [openChannelId]: 0 } : m))
  }, [openChannelId])
  const shownMentions = useMemo(
    () =>
      openChannelId && mentions[openChannelId] ? { ...mentions, [openChannelId]: 0 } : mentions,
    [mentions, openChannelId],
  )

  // Counts from the server again, once for several reasons close together.
  const countTimer = useRef<number>(undefined)
  const countAgain = useCallback(() => {
    window.clearTimeout(countTimer.current)
    countTimer.current = window.setTimeout(reload, 300)
  }, [reload])
  // Whether anything is unread in a channel that is not open.
  const waiting = useRef(false)
  useEffect(() => {
    waiting.current = [unread, mentions].some((n) =>
      Object.entries(n).some(([id, count]) => id !== openChannelId && count > 0),
    )
  })

  useEffect(
    () =>
      subscribe((event) => {
        noteInKept(communityId, event, openChannelId)
        if (
          event.type === 'message_created' &&
          event.message.channel_id !== openChannelId &&
          event.message.author?.id !== currentUserId
        ) {
          const { channel_id, seq, thread_id, author, mention, mentions } = event.message
          const adds = counts.arrived({
            channel: channel_id,
            seq,
            // A thread's replies (ADR 0040) are not the channel's unread.
            unread: !thread_id,
            mention:
              !isBlocked(author?.id) &&
              ((!!mention && !thread_id) || (mentions ?? []).includes(currentUserId)),
          })
          const plusOne = (n: Record<string, number>) => ({
            ...n,
            [channel_id]: (n[channel_id] ?? 0) + 1,
          })
          if (adds.unread) setUnread(plusOne)
          if (adds.mention) setMentions(plusOne)
        }
        // One of those counted may be gone (ADR 0215): the server's counts again.
        if (
          (event.type === 'message_deleted' ||
            event.type === 'messages_deleted' ||
            event.type === 'account_deleted' ||
            (event.type === 'message_updated' && event.message.deleted)) &&
          waiting.current
        )
          countAgain()
        if (event.type === 'person_changed') setMembersKey((k) => k + 1)
        if (event.type === 'member_joined' || event.type === 'member_removed')
          setMembersKey((k) => k + 1)
        if (event.type === 'member_updated') {
          setMembersKey((k) => k + 1)
          // Our own role changed: reload what we may do here.
          if (event.user_id === currentUserId) reload()
        }
        if (event.type === 'account_deleted') setMembersKey((k) => k + 1)
        if (event.type === 'channels_changed' || event.type === 'community_updated') reload()
        if (event.type === 'emoji_changed') void reloadCustomEmoji(communityId)
        if (event.type === 'stickers_changed') void reloadStickers(communityId)
        if (event.type === 'word_filter_changed') noteWordFilter(communityId, event.word_filter)
        // A message with a listed word got through (an old or changed app):
        // it is hidden here, and reported; the first app's report is kept
        // (ADR 0053). Only new messages: a word added later does not report
        // the history.
        if (
          (event.type === 'message_created' || event.type === 'message_updated') &&
          event.message.author &&
          event.message.author.id !== currentUserId &&
          filteredWord(communityId, event.message.text)
        )
          void reportMessage(communityId, event.message.id, 'word_filter').catch(() => undefined)
        if (event.type === 'sounds_changed') void reloadCommunitySounds(communityId)
        if (event.type === 'ownership_changed') setOwnershipKey((k) => k + 1)
        if (event.type === 'channel_created')
          setData((d) =>
            d && !d.channels.some((c) => c.id === event.channel.id)
              ? { ...d, channels: [...d.channels, event.channel] }
              : d,
          )
      }),
    [subscribe, openChannelId, currentUserId, reload, communityId, counts, countAgain],
  )

  // Read on another device (ADR 0195): the server's counts again. Read here,
  // the channel counts none already.
  useUserEvents((event, payload) => {
    if (event !== 'channel_read') return
    const { community_id, channel_id } = payload as ChannelRead
    if (community_id !== communityId || channel_id === openChannelId) return
    if (!unread[channel_id] && !mentions[channel_id]) return
    countAgain()
  })
  useEffect(() => () => window.clearTimeout(countTimer.current), [communityId])

  // The rail shows this community's totals.
  const total = Object.values(unread).reduce((sum, n) => sum + n, 0)
  const totalMentions = Object.values(shownMentions).reduce((sum, n) => sum + n, 0)
  useEffect(() => {
    if (data) setCommunityUnread(communityId, Math.min(100, total), Math.min(100, totalMentions))
  }, [communityId, data, total, totalMentions])
  // And its channels pinned to the sidebar (ADR 0161) show the counts here.
  useEffect(() => {
    if (data) showCounts(communityId, unread, shownMentions)
  }, [communityId, data, unread, shownMentions])
  useEffect(
    () => () => {
      keepCounts(communityId)
      leftCommunity(communityId)
    },
    [communityId],
  )

  const reportUnread = useCallback(
    (count: number) => {
      if (openChannelId)
        setUnread((u) => (u[openChannelId] === count ? u : { ...u, [openChannelId]: count }))
    },
    [openChannelId],
  )

  // Invisible people in voice are connected but shown offline (ADR 0017).
  const presence = useMemo(() => new Map(live.online.map((m) => [m.id, m])), [live.online])
  const online = useMemo(
    () => new Set(live.online.filter((m) => m.status !== 'offline').map((m) => m.id)),
    [live.online],
  )
  const people = useMemo(
    () =>
      members.map((m) => ({ id: m.user_id, username: m.username, display_name: m.display_name })),
    [members],
  )
  useEffect(
    () => rememberAvatars(members.map((m) => ({ id: m.user_id, avatar: m.avatar }))),
    [members],
  )

  // The community's own emoji (ADR 0038), for its messages, reactions and
  // pickers; loaded again after reconnecting (keys may have arrived since).
  const emoji = useCustomEmoji(communityId)
  useEffect(() => {
    if (live.generation > 1) {
      void reloadCustomEmoji(communityId)
      void reloadStickers(communityId)
    }
  }, [communityId, live.generation])
  const customEmoji = useMemo(
    () => ({ list: emoji.list, byId: new Map(emoji.list.map((e) => [e.id, e])) }),
    [emoji.list],
  )
  // Its stickers (ADR 0065), sent from the GIF picker and drawn in messages.
  const stickerEntry = useStickers(communityId)
  const stickers = useMemo(
    () => ({
      list: stickerEntry.list,
      byId: new Map(stickerEntry.list.map((s) => [s.id, s])),
      loaded: stickerEntry.loaded,
    }),
    [stickerEntry.list, stickerEntry.loaded],
  )

  const view = useMemo<CommunityView | null>(() => {
    if (!data) return null
    const myRole = data.community.role
    return {
      community: data.community,
      categories: data.categories ?? [],
      channels: data.channels,
      myRole,
      isOwner: myRole === 'owner',
      canModerate: myRole !== 'member',
      currentUserId,
      live,
      online,
      presence,
      members,
      membersReady: membersLoaded && (live.synced || presenceLate),
      people,
      unread,
      mentions: shownMentions,
      openChannelId,
      reportUnread,
      reload,
      shown,
      ownershipKey,
      membersKey,
    }
  }, [
    data,
    currentUserId,
    live,
    online,
    presence,
    members,
    membersLoaded,
    presenceLate,
    people,
    unread,
    shownMentions,
    openChannelId,
    reportUnread,
    reload,
    shown,
    ownershipKey,
    membersKey,
  ])

  if (data === undefined) return <>{unheard ? failed(reload) : loading}</>
  if (!view) return <>{notFound(left)}</>
  return (
    <CommunityContext.Provider value={view}>
      <CustomEmojiContext.Provider value={customEmoji}>
        <StickerContext.Provider value={stickers}>{children}</StickerContext.Provider>
      </CustomEmojiContext.Provider>
    </CommunityContext.Provider>
  )
}
