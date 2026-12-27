// SPDX-License-Identifier: AGPL-3.0-only
import { isTouch } from '../ui/phone'
import { callLineText } from '../voice/callDuration'
import { Trans, useTranslation } from 'react-i18next'
import { t, useLanguage } from '../i18n'
/**
 * Home (ADR 0056): Catch up. A welcome over the pattern band, filters, and a
 * card per place with something new: its newest message (opened on this
 * device), Open or Join, and Mark read. On the side, what each friend around
 * is doing: talking in a voice channel, a status they set, or their status.
 */
import { toast } from '../ui/toasts'
import { keep, recall } from '../data/memoryCache'
import { useEffect, useMemo, useRef, useState } from 'react'
import { listConversations } from '../api/conversations'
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
import { EmptyState } from '../ui/EmptyState'
import { Skeleton } from '../ui/Skeleton'
import { Icon, type IconName } from '../ui/Icon'
import { navigate } from '../router'
import { setSwitcherOpen, SHORTCUT } from '../switcher/switcherStore'
import { PatternBand } from '../ui/PatternBand'
import {
  catchUpGroups,
  FILTERS,
  friendsDoing,
  summary,
  type Filter,
  type Group,
  type Source,
} from './catchUpGroups'
import { joinVoiceChannel } from './joinVoice'
import { awayFor } from './lastSeen'

/** Places whose newest message is shown (the rest show their count). */
const PREVIEWS = 6

/** `call`: the newest is a call's line (ADR 0110), not a message to answer. */
type Preview = {
  id: string
  who: string
  text: string
  call?: 'answered' | 'missed' | 'declined'
}

const KEY = 'catch-up'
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
      call: m.call.declined ? 'declined' : m.call.missed ? 'missed' : 'answered',
    }
  const text = m.locked
    ? t('home.anEncryptedMessageItsKey')
    : m.text.trim() ||
      (m.sticker ? t('home.sentASticker') : m.attachments?.length ? t('home.sentAFile') : '…')
  return {
    id: m.id,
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
  const [filter, setFilter] = useState<Filter>('all')
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set())
  const [previews, setPreviews] = useState<Record<string, Preview | null>>(last?.previews ?? {})
  useEffect(() => {
    if (places) keep<KeptCatchUp>(KEY, { places, events, friends, previews })
  }, [places, events, friends, previews])
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  const conversations = useConversations()
  const activity = useFriendsActivity()
  const voice = useMemo(() => activeChannels(activity), [activity])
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

  // The cards' words and the starting names are written here: again when the
  // language changes (ADR 0157).
  const language = useLanguage()
  const groups = useMemo(
    () =>
      catchUpGroups({
        places: places && { ...places, channels: inReadersLanguage(places.channels) },
        conversations,
        voice,
        events,
        currentUserId,
        title: (c) => conversationTitle(c, currentUserId),
        dismissed,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [places, conversations, voice, events, currentUserId, dismissed, language],
  )
  const shown = groups.filter((g) => (filter === 'all' ? !g.later : g.filter === filter))

  // The newest message of the first places with messages, opened here.
  const previewKey = (g: Group) => `${g.key}:${g.count}`
  const wanted = groups
    .filter((g) => g.source)
    .slice(0, PREVIEWS)
    .map(previewKey)
    .join(' ')
  useEffect(() => {
    let active = true
    for (const g of groups.filter((x) => x.source).slice(0, PREVIEWS)) {
      const key = previewKey(g)
      if (key in previews) continue
      newest(g.source!, currentUserId)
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
    if (!g.source) {
      setDismissed((d) => new Set(d).add(g.key))
      return true
    }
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
    for (const g of groups.filter((x) => x.source)) ok = (await markRead(g)) && ok
    if (ok) toast(t('home.markedAllRead'))
  }

  async function joinRoom(g: Group) {
    if (!g.voice) return
    setBusy(g.key)
    setError(undefined)
    try {
      await join(g.voice.communityId, g.voice.channelId)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('home.couldNotJoinTheChannel'))
    } finally {
      setBusy(undefined)
    }
  }

  const doing = friendsDoing(friends ?? [], presence, activity)
  // A new account (ADR 0101): no community, friend or conversation yet. It
  // is welcomed, not welcomed back, and shown where to start.
  const fresh =
    !!places &&
    places.communities.length === 0 &&
    friends?.length === 0 &&
    conversations?.length === 0

  return (
    <div className="catch-up">
      <div className="catch-up-band">
        <PatternBand tiled />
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
      </div>
      <div className="catch-up-main">
        <div className="catch-up-tools">
          <div className="catch-up-filters" role="group" aria-label={t('home.show')}>
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
              >
                {t(`home.filter_${f}`)}
              </button>
            ))}
          </div>
          {groups.some((g) => g.source) && (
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
        <FormMessage reserve={false} text={error} />
        {!places ? (
          !error && <Skeleton kind="cards" label={t('home.loadingWhatIsNew')} />
        ) : shown.length === 0 ? (
          <>
            {/* All: the band over the filters already says "caught up" (or,
                new, where to start); saying it again here was a repeat (ADR
                0145). A filter with nothing says so. */}
            {filter !== 'all' && (
              <EmptyState>
                <p>{t('home.nothingHereRightNow')}</p>
              </EmptyState>
            )}
            {filter === 'all' && <Ideas />}
          </>
        ) : (
          <ul className="catch-up-list" aria-label={t('home.whatIsNew')}>
            {shown.map((g) => {
              const preview = previews[previewKey(g)]
              return (
                <li key={g.key} className="catch-up-card">
                  <div className="catch-up-head">
                    <CatchUpMark group={g} />
                    <Link to={g.href} className="catch-up-title">
                      {g.title}
                      <span>{g.meta}</span>
                    </Link>
                    <span className={`catch-up-tag kind-${g.filter}`}>{g.tag}</span>
                  </div>
                  {/* Its place is kept while it opens, and it fades in: the
                      cards do not jump (ADR 0078). */}
                  {preview === undefined && wanted.split(' ').includes(previewKey(g)) && (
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
                              preview.call === 'answered'
                                ? 'call-icon'
                                : `call-icon ${preview.call}`
                            }
                          >
                            <Icon name="phone" />
                          </span>{' '}
                          {preview.text}
                        </>
                      ) : (
                        <>
                          <strong>{preview.who}</strong> {preview.text}
                        </>
                      )}
                    </p>
                  )}
                  {g.voice && (
                    <p className="catch-up-preview">
                      <Trans
                        i18nKey="home.whoTalking"
                        count={g.voice.friends}
                        values={{ who: g.voice.who }}
                        components={{ strong: <strong /> }}
                      />
                    </p>
                  )}
                  {g.note && <p className="catch-up-preview">{g.note}</p>}
                  <div className="catch-up-actions">
                    {g.voice ? (
                      <button
                        type="button"
                        disabled={busy !== undefined}
                        onClick={() => void joinRoom(g)}
                      >
                        {busy === g.key ? t('home.joining') : t('home.join')}
                      </button>
                    ) : (
                      <Link to={g.href} className="catch-up-open">
                        {g.source?.kind === 'conversation' && !preview?.call
                          ? t('home.reply')
                          : t('home.open')}
                      </Link>
                    )}
                    {g.source && (
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy !== undefined}
                        onClick={() => void markRead(g)}
                      >
                        <span aria-hidden="true">{t('home.markRead2')}</span>
                        <span className="visually-hidden">
                          {t('home.markRead', { title: g.title })}
                        </span>
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <aside className="catch-up-side" aria-label={t('home.whatFriendsAreDoing')}>
        <section className="catch-up-panel">
          <h2>{t('home.activity')}</h2>
          {doing.length === 0 ? (
            <p className="muted">
              {friends?.length === 0 ? t('home.addFriendsToSee') : t('home.noneOfYourFriendsIs')}
            </p>
          ) : (
            <ul className="catch-up-friends">
              {doing.map((d) => (
                <li key={d.id}>
                  <Avatar
                    id={d.id}
                    name={d.name}
                    avatar={d.avatar}
                    size="small"
                    status={d.status}
                  />
                  <span className="catch-up-doing">
                    <strong>{d.name}</strong>
                    {d.href ? (
                      <Link to={d.href} className={d.where ? 'in-voice' : undefined}>
                        {d.what}
                        <small>{d.where}</small>
                      </Link>
                    ) : (
                      <span>{d.what}</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>
    </div>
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
  return <span className={`catch-up-mark kind-${group.filter}`} aria-hidden="true" />
}
