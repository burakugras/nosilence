// SPDX-License-Identifier: AGPL-3.0-only
import { useToday } from '../data/today'
import { LoadFailed } from '../ui/LoadFailed'
import { isTouch } from '../ui/phone'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '../i18n'
/**
 * Home (ADR 0056, 0168, 0173): people first. A greeting on a mosaic that
 * reaches the page's edges (ADR 0174), the voice rooms
 * friends are in, then a card per place with something new: its newest message
 * (opened on this device) and Mark read; with nothing new, the places the user
 * was in last. On the side, as on Friends, the next events and who is around.
 */
import { toast } from '../ui/toasts'
import type { Gone } from '../data/goneMessages'
import { keep, recall } from '../data/memoryCache'
import { soon } from '../data/soon'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { listConversations, openDirect, type ConversationSummary } from '../api/conversations'
import { inReadersLanguage } from '../communities/channelName'
import { listUpcomingEvents, type UpcomingEvent } from '../api/events'
import { listPlaces, type Places } from '../api/places'
import { listFriends, type Person } from '../api/social'
import { refreshCommunities, useCommunityList } from '../communities/communityList'
import { CommunityMark } from '../ui/CommunityMark'
import { setCreateJoinOpen } from '../communities/createJoinStore'
import { FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { useUserEvents } from '../gateway/userLive'
import { useFriendsPresence } from '../presence/friendsPresence'
import { activeChannels, useFriendsActivity } from '../presence/friendsActivity'
import {
  conversationTitle,
  refreshConversations,
  useConversations,
} from '../social/conversationsStore'
import { Avatar } from '../ui/Avatar'
import { Skeleton } from '../ui/Skeleton'
import { TileBand } from '../ui/TileBand'
import { Icon, type IconName } from '../ui/Icon'
import { navigate } from '../router'
import { setSwitcherOpen, SHORTCUT } from '../switcher/switcherStore'
import { recentPlaces } from '../switcher/recent'
import {
  catchUpGroups,
  friendsDoing,
  lastPlaces,
  roomsOf,
  summary,
  type Group,
  type Room,
} from './catchUpGroups'
import { ComingUp } from './ComingUp'
import { Rooms } from './Rooms'
import { joinVoiceChannel } from './joinVoice'
import { awayFor } from './lastSeen'
import { afterName, apiFor, newest, sent, type Newest } from './newest'

/** Cards shown before "Show all". */
const PREVIEWS = 6
/** With all shown, places whose newest message is opened (the rest show their count). */
const ALL_PREVIEWS = 24

const KEY = 'catch-up'

/** Friends around, beside what is new; the rest are on the Friends page. */
const AROUND = 6

/** What else changes what is shown here; the newest messages have words of their own. */
const CHANGES = [
  // Read on another device: its card goes (ADR 0195).
  'channel_read',
  'event_started',
  'events_changed',
  // Names, and places that come and go (ADR 0215).
  'places_changed',
  'community_renamed',
  'community_restyled',
  'community_left',
  'friends_changed',
]

/** What changes the newest message of one place. */
const PLACED = ['notify', 'message_changed', 'dm_created', 'dm_updated']

/** All cards, in a list of some. */
const EVERY = '*'

/** The card of a preview's key: `channel:<id>:<count>`. */
const placeKey = (key: string) => key.slice(0, key.lastIndexOf(':'))

const few = (count: number) => (count > 99 ? '99+' : count)

type KeptCatchUp = {
  places: Places
  events?: UpcomingEvent[]
  friends?: Person[]
  previews: Record<string, Newest>
}

export function CatchUp({
  currentUserId,
  name,
  notices,
  join = joinVoiceChannel,
}: {
  currentUserId: string
  name: string
  /** What asks for an answer, under the greeting. */
  notices?: ReactNode
  join?: typeof joinVoiceChannel
}) {
  const { t } = useTranslation()
  // What was here last time shows at once while it loads again (ADR 0080).
  const [last] = useState(() => recall<KeptCatchUp>(KEY))
  const [places, setPlaces] = useState<Places | undefined>(last?.places)
  const [events, setEvents] = useState<UpcomingEvent[] | undefined>(last?.events)
  const [friends, setFriends] = useState<Person[] | undefined>(last?.friends)
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set())
  const [previews, setPreviews] = useState<Record<string, Newest>>(last?.previews ?? {})
  useEffect(() => {
    if (places) keep<KeptCatchUp>(KEY, { places, events, friends, previews })
  }, [places, events, friends, previews])
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  // Nothing heard yet; what was here before stays (ADR 0185).
  const [unheard, setUnheard] = useState(false)
  const failed = unheard && !places
  const conversations = useConversations()
  const activity = useFriendsActivity()
  const presence = useFriendsPresence()

  const reload = () => {
    listPlaces()
      .then((p) => {
        setPlaces(p)
        setUnheard(false)
      })
      .catch(() => setUnheard(true))
    listUpcomingEvents()
      .then(setEvents)
      .catch(() => {})
    listFriends()
      .then((f) => setFriends(f.friends))
      .catch(() => {})
  }
  useEffect(() => reload(), [])
  // The cards whose newest message may be another now (ADR 0215), and how
  // often that was; `EVERY` stands for all of them.
  const touched = useRef(new Set<string>())
  const [asks, setAsks] = useState<Record<string, number>>({})
  // Something here changed: ask for it again (a little later, once).
  const [again] = useState(() =>
    soon(
      () => {
        reload()
        const now = [...touched.current]
        touched.current.clear()
        if (now.length > 0)
          setAsks((was) => ({
            ...was,
            ...Object.fromEntries(now.map((k) => [k, (was[k] ?? 0) + 1])),
          }))
      },
      800,
      4000,
    ),
  )
  useUserEvents((event, payload) => {
    const about = payload as Partial<
      Gone & { channel_id: string; conversation_id: string; community_id: string }
    >
    if (event === 'messages_gone' || event === 'dm_deleted') {
      // Its words go at once.
      const gone = new Set(about.ids ?? [(payload as { id: string }).id])
      const left = (p: Newest) => !p || p === 'failed' || !gone.has(p.id)
      for (const [key, p] of Object.entries(previews))
        if (!left(p)) touched.current.add(placeKey(key))
      setPreviews((had) => Object.fromEntries(Object.entries(had).filter(([, p]) => left(p))))
      if (about.author_id) touched.current.add(EVERY)
    } else if (PLACED.includes(event)) {
      const key = about.conversation_id
        ? `conversation:${about.conversation_id}`
        : `channel:${about.channel_id}`
      touched.current.add(key)
      // Marked read here, and something new since: it is back.
      if (event === 'notify' || event === 'dm_created')
        setDismissed((d) => (d.has(key) ? new Set([...d].filter((k) => k !== key)) : d))
    } else if (event === 'person_changed' || event === 'joined') touched.current.add(EVERY)
    else if (!CHANGES.includes(event)) return
    again.call()
  })
  useEffect(() => again.cancel, [again])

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
  const opened = shown.slice(0, all ? ALL_PREVIEWS : PREVIEWS)
  const wanted = opened.map(previewKey).join(' ')
  // Which time of asking each one shown is from.
  const answered = useRef(new Map<string, number>())
  useEffect(() => {
    let active = true
    for (const g of opened) {
      const key = previewKey(g)
      const turn = (asks[g.key] ?? 0) + (asks[EVERY] ?? 0)
      if (key in previews && (answered.current.get(key) ?? 0) === turn) continue
      newest(g.source, currentUserId)
        .then((p) => {
          if (!active) return
          answered.current.set(key, turn)
          setPreviews((had) => ({ ...had, [key]: p }))
        })
        // What was there stays until there is an answer.
        .catch(() => active && setPreviews((had) => ({ [key]: 'failed', ...had })))
    }
    return () => {
      active = false
    }
    // Only when the places or their messages change, not on every preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, asks])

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

  const fold = groups.length > PREVIEWS && !all
  const cards = fold ? shown.slice(0, PREVIEWS) : shown

  return (
    <div className="catch-up">
      <div className="catch-up-main">
        <div className="catch-up-band">
          <TileBand />
          <div className="catch-up-welcome">
            <h2>{fresh ? t('home.welcome', { name }) : t('home.welcomeBack', { name })}</h2>
            <p>
              {fresh
                ? t('home.hereIsWhereToStart')
                : places
                  ? summary(groups, awayFor())
                  : failed
                    ? t('ui.couldNotLoad')
                    : t('home.lookingAtWhatIsNew')}
            </p>
          </div>
        </div>
        {notices}
        {!fresh && !failed && (
          <Rooms rooms={places && rooms} busy={busy} onJoin={(room) => void joinRoom(room)} />
        )}
        <FormMessage reserve={false} text={error} />
        {!places ? (
          failed ? (
            <LoadFailed again={reload} />
          ) : (
            <Skeleton kind="cards" label={t('home.loadingWhatIsNew')} />
          )
        ) : shown.length === 0 ? (
          <Ideas />
        ) : (
          <section className="home-block">
            <div className="home-block-head">
              <h3>
                {groups.length > 0 ? t('home.waitingForYou') : t('home.whereYouLeftOff')}
                {groups.length > 0 && <span className="home-count">{groups.length}</span>}
              </h3>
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
              {cards.map((g) => (
                <PlaceCard
                  key={g.key}
                  group={g}
                  preview={previews[previewKey(g)]}
                  pending={wanted.split(' ').includes(previewKey(g))}
                  busy={busy !== undefined}
                  onRead={groups.length > 0 ? () => void markRead(g) : undefined}
                />
              ))}
            </ul>
            {fold && (
              <button type="button" className="home-all" onClick={() => setAll(true)}>
                {t('home.showAll', { count: groups.length })}
              </button>
            )}
          </section>
        )}
      </div>
      <div className="catch-up-side">
        <div>
          <ComingUp
            events={events ?? []}
            currentUserId={currentUserId}
            onChanged={reload}
            onError={() => setError(t('social.somethingWentWrongPleaseTry'))}
          />
          {friends && (
            <aside className="home-block" aria-label={t('home.whatFriendsAreDoing')}>
              <h3>
                {t('home.aroundNow')}
                {around.length > 0 && <span className="home-count">{around.length}</span>}
              </h3>
              {around.length === 0 ? (
                <p className="muted">
                  {friends.length === 0
                    ? t('home.addFriendsToSee')
                    : doing.length > 0
                      ? t('home.everyoneIsInARoom')
                      : t('home.noneOfYourFriendsIs')}
                </p>
              ) : (
                <ul className="catch-up-friends">
                  {around.slice(0, AROUND).map((d) => (
                    <li key={d.id}>
                      <Avatar id={d.id} name={d.name} avatar={d.avatar} status={d.status} />
                      <span className="catch-up-doing">
                        <Link to={`/friends?with=${d.id}`}>{d.name}</Link>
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
    </div>
  )
}

/**
 * A place on a card (ADR 0173): whose it is and how many are new, its newest
 * message in two lines, when, and Mark read. The whole card opens it.
 */
function PlaceCard({
  group: g,
  preview,
  pending,
  busy,
  onRead,
}: {
  group: Group
  /** Undefined until it is opened. */
  preview?: Newest
  /** Its newest message is asked for. */
  pending: boolean
  busy: boolean
  /** Only where something is new. */
  onRead?: () => void
}) {
  useToday()
  const { t } = useTranslation()
  return (
    <li className="catch-up-card">
      <div className="catch-up-head">
        <CatchUpMark group={g} />
        <Link to={g.href} className="catch-up-title">
          <strong>{g.title}</strong> <span>{g.place}</span>
        </Link>
        {g.count > 0 && onRead && (
          <span className={g.mentions > 0 ? 'catch-up-count mention' : 'catch-up-count'}>
            <span aria-hidden="true">{g.mentions > 0 ? `@${few(g.mentions)}` : few(g.count)}</span>
            <span className="visually-hidden">
              {t('home.newMessages', { count: g.count })}
              {g.mentions > 0 && `, ${t('home.mention')}`}
            </span>
          </span>
        )}
      </div>
      {/* Two lines high from the start, so nothing moves (ADR 0078). */}
      <div className="catch-up-words">
        {preview === undefined && pending && (
          <p className="catch-up-preview pending" aria-hidden="true">
            <span className="skeleton-bar" />
          </p>
        )}
        {preview === null && <p className="catch-up-preview muted">{t('stats.noMessagesYet')}</p>}
        {preview && preview !== 'failed' && (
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
                {/* In a direct conversation the card's title says who already. */}
                {preview.who !== g.title && <strong>{preview.who} </strong>}
                {preview.who !== g.title ? afterName(preview) : preview.text}
              </>
            )}
          </p>
        )}
      </div>
      <div className="catch-up-foot">
        {preview && preview !== 'failed' && <time dateTime={preview.at}>{sent(preview.at)}</time>}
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
      </div>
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

/** The card's mark (ADR 0087): whose or where it is, at a glance. */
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
