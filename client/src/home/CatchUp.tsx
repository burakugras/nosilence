// SPDX-License-Identifier: AGPL-3.0-only
import { isTouch } from '../ui/phone'
import { callLineText } from '../voice/callDuration'
import { useTranslation } from 'react-i18next'
import { t, useLanguage } from '../i18n'
/**
 * Home (ADR 0056, 0168): people first. A greeting, the voice rooms friends
 * are in, then a row per place with something new: its newest message (opened
 * on this device), Open and Mark read; with nothing new, the places the user
 * was in last. On the side, the next events and the friends around.
 */
import { toast } from '../ui/toasts'
import { keep, recall } from '../data/memoryCache'
import { useEffect, useMemo, useRef, useState } from 'react'
import { listConversations, openDirect, type ConversationSummary } from '../api/conversations'
import { mentionable } from '../communities/mentionNames'
import { inReadersLanguage } from '../communities/channelName'
import { namesForMentions } from '../communities/mentions'
import { listUpcomingEvents, type UpcomingEvent } from '../api/events'
import { listPlaces, type Places } from '../api/places'
import { listFriends, type Person } from '../api/social'
import { refreshCommunities, useCommunityList } from '../communities/communityList'
import { CommunityMark } from '../ui/CommunityMark'
import { setCreateJoinOpen } from '../communities/createJoinStore'
import { FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { useUserEvents } from '../gateway/userLive'
import { channelApi, conversationMessages } from '../keys/sealedMessages'
import { useFriendsPresence } from '../presence/friendsPresence'
import { activeChannels, useFriendsActivity } from '../presence/friendsActivity'
import {
  conversationTitle,
  refreshConversations,
  useConversations,
} from '../social/conversationsStore'
import { Avatar } from '../ui/Avatar'
import { Skeleton } from '../ui/Skeleton'
import { Icon, type IconName } from '../ui/Icon'
import { navigate } from '../router'
import { setSwitcherOpen, SHORTCUT } from '../switcher/switcherStore'
import { formatDay, formatTime } from '../ui/dates'
import { recentPlaces } from '../switcher/recent'
import {
  catchUpGroups,
  friendsDoing,
  lastPlaces,
  roomsOf,
  summary,
  type Group,
  type Room,
  type Source,
} from './catchUpGroups'
import { ComingUp } from './ComingUp'
import { Rooms } from './Rooms'
import { joinVoiceChannel } from './joinVoice'
import { awayFor } from './lastSeen'

/** Places whose newest message is shown (the rest show their count). */
const PREVIEWS = 6

/** `call`: the newest is a call's line (ADR 0110), not a message to answer. */
type Preview = {
  id: string
  who: string
  text: string
  /** When it was sent. */
  at: string
  call?: 'answered' | 'missed' | 'declined'
}

const KEY = 'catch-up'

/** Friends around, beside what is new; the rest are on the Friends page. */
const AROUND = 6

/** The time today, else the day. */
const sent = (at: string) =>
  new Date(at).toDateString() === new Date().toDateString() ? formatTime(at) : formatDay(at)

const few = (count: number) => (count > 99 ? '99+' : count)

type KeptCatchUp = {
  places: Places
  events?: UpcomingEvent[]
  friends?: Person[]
  previews: Record<string, Preview | null>
}

const apiFor = (s: Source) =>
  s.kind === 'channel'
    ? { api: channelApi(s.communityId, s.channelId), where: s.channelId }
    : { api: conversationMessages(s.conversationId), where: s.conversationId }

/** The newest message of a place, opened here. */
async function newest(source: Source, currentUserId: string): Promise<Preview | null> {
  const { api, where } = apiFor(source)
  const page = await api.list(where)
  const m = page.messages[page.messages.length - 1]
  if (!m) return null
  if (m.call)
    return {
      id: m.id,
      who: '',
      text: callLineText(m, currentUserId),
      at: m.inserted_at,
      call: m.call.declined ? 'declined' : m.call.missed ? 'missed' : 'answered',
    }
  const text = m.locked
    ? t('home.anEncryptedMessageItsKey')
    : m.text.trim() ||
      (m.sticker ? t('home.sentASticker') : m.attachments?.length ? t('home.sentAFile') : '…')
  return {
    id: m.id,
    at: m.inserted_at,
    who: m.webhook?.name ?? m.author?.display_name ?? t('home.deletedUser'),
    text: (m.mentions?.length ? namesForMentions(text, await mentionable(source)) : text).slice(
      0,
      160,
    ),
  }
}

export function CatchUp({
  currentUserId,
  name,
  join = joinVoiceChannel,
}: {
  currentUserId: string
  name: string
  join?: typeof joinVoiceChannel
}) {
  const { t } = useTranslation()
  // What was here last time shows at once while it loads again (ADR 0080).
  const [last] = useState(() => recall<KeptCatchUp>(KEY))
  const [places, setPlaces] = useState<Places | undefined>(last?.places)
  const [events, setEvents] = useState<UpcomingEvent[] | undefined>(last?.events)
  const [friends, setFriends] = useState<Person[] | undefined>(last?.friends)
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set())
  const [previews, setPreviews] = useState<Record<string, Preview | null>>(last?.previews ?? {})
  useEffect(() => {
    if (places) keep<KeptCatchUp>(KEY, { places, events, friends, previews })
  }, [places, events, friends, previews])
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  const conversations = useConversations()
  const activity = useFriendsActivity()
  const presence = useFriendsPresence()

  const reload = () => {
    listPlaces()
      .then(setPlaces)
      .catch(() => setError(t('home.couldNotLoadWhatIs')))
    listUpcomingEvents()
      .then(setEvents)
      .catch(() => setEvents([]))
  }
  useEffect(() => {
    reload()
    listFriends()
      .then((f) => setFriends(f.friends))
      .catch(() => setFriends([]))
  }, [])
  // Something new arrived: count it again (a little later, once).
  const soon = useRef<number>(undefined)
  useUserEvents((event) => {
    if (!['notify', 'dm_created', 'event_started', 'events_changed'].includes(event)) return
    window.clearTimeout(soon.current)
    soon.current = window.setTimeout(reload, 800)
  })
  useEffect(() => () => window.clearTimeout(soon.current), [])

  // The rows' words and the starting names are written here: again when the
  // language changes (ADR 0157).
  const language = useLanguage()
  const named = useMemo(
    () => places && { ...places, channels: inReadersLanguage(places.channels) },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [places, language],
  )
  const [visited] = useState(() => recentPlaces(currentUserId))
  const { groups, before } = useMemo(() => {
    const input = {
      places: named,
      conversations,
      currentUserId,
      title: (c: ConversationSummary) => conversationTitle(c, currentUserId),
    }
    return {
      groups: catchUpGroups({ ...input, dismissed }),
      before: lastPlaces({ ...input, visited }),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [named, conversations, currentUserId, dismissed, visited, language])
  const rooms = useMemo(
    () => roomsOf(activeChannels(activity), named),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activity, named, language],
  )
  const shown = groups.length > 0 ? groups : before

  // The newest message of the first places with messages, opened here.
  const previewKey = (g: Group) => `${g.key}:${g.count}`
  const wanted = shown.slice(0, PREVIEWS).map(previewKey).join(' ')
  useEffect(() => {
    let active = true
    for (const g of shown.slice(0, PREVIEWS)) {
      const key = previewKey(g)
      if (key in previews) continue
      newest(g.source, currentUserId)
        .then((p) => active && setPreviews((all) => ({ ...all, [key]: p })))
        .catch(() => active && setPreviews((all) => ({ ...all, [key]: null })))
    }
    return () => {
      active = false
    }
    // Only when the places change, not on every preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted])

  /** Marks a card's place read; false if that failed (the error is shown). */
  async function markRead(g: Group): Promise<boolean> {
    setBusy(g.key)
    setError(undefined)
    try {
      // The newest message now, not the one the card showed.
      const latest = await newest(g.source, currentUserId)
      if (latest) {
        const { api, where } = apiFor(g.source)
        await api.markRead(where, latest.id)
      }
      setDismissed((d) => new Set(d).add(g.key))
      if (g.source.kind === 'conversation') void refreshConversations(listConversations)
      else void refreshCommunities()
      return true
    } catch {
      setError(t('home.couldNotMarkItRead'))
      return false
    } finally {
      setBusy(undefined)
    }
  }

  async function markAllRead() {
    let ok = true
    for (const g of groups) ok = (await markRead(g)) && ok
    if (ok) toast(t('home.markedAllRead'))
  }

  async function joinRoom(room: Room) {
    setBusy(room.channelId)
    setError(undefined)
    try {
      await join(room.communityId, room.channelId)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('home.couldNotJoinTheChannel'))
    } finally {
      setBusy(undefined)
    }
  }

  const message = (id: string) =>
    openDirect(id).then(
      (conversation) => navigate(`/messages/${conversation}`),
      () => setError(t('home.couldNotOpenTheConversation')),
    )

  // Friends in a voice channel are in the rooms above.
  const doing = friendsDoing(friends ?? [], presence, activity)
  const around = doing.filter((d) => !d.href)
  // A new account (ADR 0101): no community, friend or conversation yet. It
  // is welcomed, not welcomed back, and shown where to start.
  const fresh =
    !!places &&
    places.communities.length === 0 &&
    friends?.length === 0 &&
    conversations?.length === 0

  return (
    <div className="catch-up">
      <div className="catch-up-welcome">
        <h2>{fresh ? t('home.welcome', { name }) : t('home.welcomeBack', { name })}</h2>
        <p>
          {fresh
            ? t('home.hereIsWhereToStart')
            : places
              ? summary(groups, awayFor())
              : t('home.lookingAtWhatIsNew')}
        </p>
      </div>
      {!fresh && !(error && !places) && (
        <Rooms rooms={places && rooms} busy={busy} onJoin={(room) => void joinRoom(room)} />
      )}
      <div className="catch-up-main">
        <FormMessage reserve={false} text={error} />
        {!places ? (
          !error && <Skeleton kind="people" rows={3} label={t('home.loadingWhatIsNew')} />
        ) : shown.length === 0 ? (
          <Ideas />
        ) : (
          <section className="home-block">
            <div className="home-block-head">
              <h3>{groups.length > 0 ? t('home.waitingForYou') : t('home.whereYouLeftOff')}</h3>
              {groups.length > 0 && (
                <button
                  type="button"
                  className="catch-up-all"
                  disabled={busy !== undefined}
                  onClick={() => void markAllRead()}
                >
                  {t('home.markAllRead')}
                </button>
              )}
            </div>
            <ul
              className="catch-up-list"
              aria-label={groups.length > 0 ? t('home.whatIsNew') : t('home.whereYouLeftOff')}
            >
              {shown.map((g) => (
                <PlaceRow
                  key={g.key}
                  group={g}
                  preview={previews[previewKey(g)]}
                  pending={wanted.split(' ').includes(previewKey(g))}
                  busy={busy !== undefined}
                  onRead={groups.length > 0 ? () => void markRead(g) : undefined}
                />
              ))}
            </ul>
          </section>
        )}
      </div>
      <div className="catch-up-side">
        <ComingUp
          events={events ?? []}
          currentUserId={currentUserId}
          onChanged={reload}
          onError={() => setError(t('social.somethingWentWrongPleaseTry'))}
        />
        {friends && (around.length > 0 || doing.length === 0) && (
          <aside className="home-block" aria-label={t('home.whatFriendsAreDoing')}>
            <h3>
              {t('home.aroundNow')}
              {around.length > 0 && <span className="home-count">{around.length}</span>}
            </h3>
            {around.length === 0 ? (
              <p className="muted">
                {friends.length === 0 ? t('home.addFriendsToSee') : t('home.noneOfYourFriendsIs')}
              </p>
            ) : (
              <ul className="catch-up-friends">
                {around.slice(0, AROUND).map((d) => (
                  <li key={d.id}>
                    <Avatar id={d.id} name={d.name} avatar={d.avatar} status={d.status} />
                    <span className="catch-up-doing">
                      <strong>{d.name}</strong>
                      <span>{d.what}</span>
                    </span>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={t('home.messageTo', { name: d.name })}
                      title={t('social.message')}
                      onClick={() => void message(d.id)}
                    >
                      <Icon name="chat" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {around.length > AROUND && (
              <Link to="/friends" className="home-all">
                {t('home.allFriends')}
              </Link>
            )}
          </aside>
        )}
      </div>
    </div>
  )
}

/**
 * A place on one row (ADR 0168): whose it is, its newest message in one line,
 * when, and how many are new. The whole row opens it; Open and Mark read come
 * over its end with the pointer or the keyboard.
 */
function PlaceRow({
  group: g,
  preview,
  pending,
  busy,
  onRead,
}: {
  group: Group
  /** Undefined until it is opened, null if it could not be. */
  preview?: Preview | null
  /** Its newest message is asked for: its line keeps its place (ADR 0078). */
  pending: boolean
  busy: boolean
  /** Only where something is new. */
  onRead?: () => void
}) {
  const { t } = useTranslation()
  return (
    <li className="catch-up-card">
      <CatchUpMark group={g} />
      <div className="catch-up-words">
        <Link to={g.href} className="catch-up-title">
          {g.title} <span>{g.place}</span>
        </Link>
        {preview === undefined && pending && (
          <p className="catch-up-preview pending" aria-hidden="true">
            <span className="skeleton-bar" />
          </p>
        )}
        {preview && (
          <p className="catch-up-preview arrived">
            {preview.call ? (
              <>
                <span
                  className={
                    preview.call === 'answered' ? 'call-icon' : `call-icon ${preview.call}`
                  }
                >
                  <Icon name="phone" />
                </span>{' '}
                {preview.text}
              </>
            ) : (
              <>
                {/* In a direct conversation the row's title says who already. */}
                {preview.who !== g.title && <strong>{preview.who} </strong>}
                {preview.text}
              </>
            )}
          </p>
        )}
      </div>
      <span className="catch-up-when">
        {preview && <time dateTime={preview.at}>{sent(preview.at)}</time>}
        {g.count > 0 && onRead && (
          <span className={g.mentions > 0 ? 'catch-up-count mention' : 'catch-up-count'}>
            <span aria-hidden="true">{g.mentions > 0 ? `@${few(g.mentions)}` : few(g.count)}</span>
            <span className="visually-hidden">
              {t('home.newMessages', { count: g.count })}
              {g.mentions > 0 && `, ${t('home.mention')}`}
            </span>
          </span>
        )}
      </span>
      <span className="catch-up-actions">
        {onRead && (
          <button
            type="button"
            className="icon-button"
            aria-label={t('home.markRead', { title: g.title })}
            title={t('home.markRead2')}
            disabled={busy}
            onClick={onRead}
          >
            <Icon name="check" />
          </button>
        )}
        <Link to={g.href} className="catch-up-open">
          {onRead && g.source.kind === 'conversation' && !preview?.call
            ? t('home.reply')
            : t('home.open')}
        </Link>
      </span>
    </li>
  )
}

/** Where to go when there is nothing new (ADR 0068): three ways on. */
function Ideas() {
  const { t } = useTranslation()
  const ideas: { icon: IconName; title: string; text: string; go: () => void }[] = [
    {
      icon: 'search',
      title: t('home.findAChannelOrPerson'),
      text: isTouch() ? t('phone.jumpAnywhere') : t('home.jumpAnywhereWith', { SHORTCUT }),
      go: () => setSwitcherOpen(true),
    },
    {
      icon: 'people',
      title: t('home.addAFriend'),
      text: t('home.shareYourUsernameOrAdd'),
      go: () => navigate('/friends'),
    },
    {
      icon: 'plus',
      title: t('home.createOrJoin'),
      text: t('home.startACommunityOrOpen'),
      go: () => setCreateJoinOpen(true),
    },
  ]
  return (
    <ul className="catch-up-ideas" aria-label={t('home.ideas')}>
      {ideas.map((idea) => (
        <li key={idea.title}>
          <button type="button" onClick={idea.go}>
            <span className="catch-up-idea-icon">
              <Icon name={idea.icon} />
            </span>
            <strong>{idea.title}</strong>
            <span>{idea.text}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** The row's mark (ADR 0087): whose or where it is, at a glance. */
function CatchUpMark({ group }: { group: Group }) {
  const communities = useCommunityList()
  const mark = group.mark
  if (mark && 'person' in mark)
    return (
      <span className="catch-up-figure" aria-hidden="true">
        <Avatar id={mark.person.id} name={mark.person.name} avatar={mark.person.avatar} />
      </span>
    )
  if (mark && 'community' in mark) {
    const community = communities?.find((c) => c.id === mark.community)
    return (
      <span className="catch-up-figure" aria-hidden="true">
        <CommunityMark id={mark.community} color={community?.color} picture={community?.picture} />
      </span>
    )
  }
  return (
    <span className="catch-up-figure" aria-hidden="true">
      <span className="catch-up-mark" />
    </span>
  )
}
