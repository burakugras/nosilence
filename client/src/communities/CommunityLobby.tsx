// SPDX-License-Identifier: AGPL-3.0-only
import { useToday } from '../data/today'
import { useTranslation } from 'react-i18next'
/**
 * A community's lobby (ADR 0055, 0177): what opens when no channel is picked.
 * A band of circles in the community's colours with its name and, in the
 * circles, who is in voice now; who would talk (ADR 0178); then cards as on Home: the voice rooms with
 * Join, the text channels with their newest message (opened on this device),
 * and beside them what is planned.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import type { Channel } from '../api/communities'
import { setInterest, type CommunityEvent } from '../api/events'
import { FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import type { Gone } from '../data/goneMessages'
import { keep, recall } from '../data/memoryCache'
import { useUserEvents } from '../gateway/userLive'
import { afterName, newest, sent, type Newest } from '../home/newest'
import { currentLanguage } from '../i18n'
import { DATE_LOCALES } from '../i18n/languages'
import { Avatar } from '../ui/Avatar'
import { CommunityMark } from '../ui/CommunityMark'
import { markColors } from '../ui/colors'
import { Icon } from '../ui/Icon'
import { useCallState } from '../voice/callState'
import { channelOf, endCall } from '../voice/call'
import { channelIcon } from './channelIcon'
import { useCommunity } from './communityContext'
import { whenText } from './events/eventTime'
import { useCommunityEvents } from './events/eventsStore'
import { LobbyBand } from './LobbyBand'
import { LobbyReady } from './LobbyReady'
import { lobbyPreviewsKey } from './lobbyPreviews'
import { useJoinVoice } from './useJoinVoice'

/** Cards shown of each kind before "Show all". */
const SHOWN = 6
/** With all shown, channels whose newest message is opened. */
const ALL_PREVIEWS = 24
/** Pictures in a room's card; the rest are a number. */
const FACES = 5
/** The rest are under Events in the channel list. */
const EVENTS = 3

const few = (count: number) => (count > 99 ? '99+' : count)

/** The first few, those that matter most now, still in the list's own order. */
function firstOf(channels: Channel[], weight: (c: Channel) => number) {
  if (channels.length <= SHOWN) return channels
  const first = new Set([...channels].sort((a, b) => weight(b) - weight(a)).slice(0, SHOWN))
  return channels.filter((c) => first.has(c))
}

export function CommunityLobby({ header }: { header: ReactNode }) {
  const { t } = useTranslation()
  const view = useCommunity()
  const { community, channels, presence, members, unread, mentions, live, currentUserId } = view
  const { call, joining, message, setMessage, joinChannel } = useJoinVoice(community)
  const { speaking } = useCallState()
  const { events, reload } = useCommunityEvents(community.id, live)
  const [allRooms, setAllRooms] = useState(false)
  const [allChannels, setAllChannels] = useState(false)

  const people = [...presence.values()]
  const inRoom = (c: Channel) => people.filter((p) => p.voice_channel_id === c.id)
  const voice = channels.filter((c) => c.kind === 'voice')
  const text = channels.filter((c) => c.kind === 'text')
  const talking = voice.reduce((n, c) => n + inRoom(c).length, 0)
  const here = channelOf(call)?.id

  const rooms = allRooms ? voice : firstOf(voice, (c) => inRoom(c).length)
  const cards = allChannels
    ? text
    : firstOf(text, (c) => (mentions[c.id] ? 2 : unread[c.id] ? 1 : 0))
  const previews = usePreviews(
    community.id,
    currentUserId,
    cards.slice(0, ALL_PREVIEWS).map((c) => ({ id: c.id, count: unread[c.id] ?? 0 })),
  )

  const joinButton = (c: Channel, label: string, quiet: boolean) => (
    <button
      type="button"
      className={quiet ? 'secondary' : undefined}
      aria-label={label}
      disabled={joining !== undefined}
      onClick={() => void joinChannel(c)}
    >
      {joining === c.id ? t('home.joining') : t('home.join')}
    </button>
  )
  const interest = (e: CommunityEvent, on: boolean) =>
    setInterest(e.id, on).then(reload, () => setMessage(t('social.somethingWentWrongPleaseTry')))
  const part = (at: string, options: Intl.DateTimeFormatOptions) =>
    new Date(at).toLocaleDateString(DATE_LOCALES[currentLanguage()], options)

  return (
    <>
      {header}
      <div className="main-scroll lobby">
        <div className="lobby-band" style={bandColors(community.id, community.color)}>
          <LobbyBand
            communityId={community.id}
            rooms={voice.map((c) => ({ id: c.id, name: c.name, people: inRoom(c) }))}
            speaking={speaking}
          >
            <div className="lobby-name">
              <CommunityMark
                id={community.id}
                color={community.color}
                picture={community.picture}
                size="large"
              />
              <div>
                <span className="lobby-label">{t('communities.community')}</span>
                <h1>{community.name}</h1>
                <p>
                  {t('communities.memberCount', { count: members.length })} ·{' '}
                  {talking ? t('communities.inVoice', { talking }) : t('communities.nobodyInVoice')}
                </p>
              </div>
            </div>
          </LobbyBand>
        </div>

        <div className="lobby-body">
          <FormMessage reserve={false} text={message} />
          {voice.length > 0 && (
            <LobbyReady
              rooms={voice.map((c) => ({ channel: c, people: inRoom(c).length }))}
              joining={joining !== undefined}
              join={joinChannel}
            />
          )}
          {voice.length > 0 && (
            <section className="home-block lobby-rooms" aria-labelledby="lobby-rooms">
              <h2 id="lobby-rooms">{t('home.voiceRooms')}</h2>
              <ul>
                {rooms.map((c) => {
                  const who = inRoom(c)
                  return (
                    <li key={c.id} className="lobby-room">
                      <span className={who.length > 0 ? 'lobby-icon live' : 'lobby-icon'}>
                        <Icon name="speaker" />
                      </span>
                      <div className="lobby-room-words">
                        <Link to={`/c/${community.id}/${c.id}`}>{c.name}</Link>
                        {who.length === 0 ? (
                          <p>{t('communities.emptySeats', { count: c.capacity ?? 0 })}</p>
                        ) : (
                          <ul aria-label={t('communities.talkingInNow', { name: c.name })}>
                            {who.slice(0, FACES).map((p) => (
                              <li
                                key={p.id}
                                title={p.display_name}
                                className={speaking.includes(p.id) ? 'speaking' : undefined}
                              >
                                <Avatar
                                  id={p.id}
                                  name={p.display_name}
                                  avatar={p.avatar}
                                  size="small"
                                />
                                <span className="visually-hidden">{p.display_name}</span>
                              </li>
                            ))}
                            {who.length > FACES && <li>+{who.length - FACES}</li>}
                          </ul>
                        )}
                      </div>
                      {here === c.id ? (
                        <button
                          type="button"
                          className="lobby-leave"
                          title={t('communities.disconnectFromVoice')}
                          onClick={endCall}
                        >
                          {t('communities.leave')}
                        </button>
                      ) : (
                        joinButton(
                          c,
                          t('communities.joinFromTheLobby', { name: c.name }),
                          who.length === 0,
                        )
                      )}
                    </li>
                  )
                })}
              </ul>
              {rooms.length < voice.length && (
                <button type="button" className="home-all" onClick={() => setAllRooms(true)}>
                  {t('home.showAll', { count: voice.length })}
                </button>
              )}
            </section>
          )}

          <div className={events.length > 0 && text.length > 0 ? 'lobby-more' : undefined}>
            {text.length > 0 && (
              <section className="home-block" aria-labelledby="lobby-channels">
                <h2 id="lobby-channels">
                  {t('communities.textChannels')}
                  <span className="home-count">{text.length}</span>
                </h2>
                <ul className="catch-up-list" aria-labelledby="lobby-channels">
                  {cards.map((c) => (
                    <ChannelCard
                      key={c.id}
                      channel={c}
                      to={`/c/${community.id}/${c.id}`}
                      unread={unread[c.id] ?? 0}
                      mentions={mentions[c.id] ?? 0}
                      preview={previews[c.id]}
                    />
                  ))}
                </ul>
                {cards.length < text.length && (
                  <button type="button" className="home-all" onClick={() => setAllChannels(true)}>
                    {t('home.showAll', { count: text.length })}
                  </button>
                )}
              </section>
            )}
            {events.length > 0 && (
              <section className="home-block" aria-labelledby="lobby-events">
                <h2 id="lobby-events">{t('home.upcomingEvents')}</h2>
                <ul className="home-events" aria-labelledby="lobby-events">
                  {events.slice(0, EVENTS).map((e) => {
                    // A live event in a voice channel is joined from its row,
                    // as a room is (ADR 0088).
                    const room = voice.find((c) => c.id === e.channel_id)
                    const place = room?.name ?? e.location
                    const mine = e.interested.includes(currentUserId)
                    return (
                      <li key={e.id}>
                        <span className="home-event-day" aria-hidden="true">
                          <strong>{part(e.starts_at, { day: 'numeric' })}</strong>
                          {part(e.starts_at, { month: 'short' })}
                        </span>
                        <span className="home-event-words">
                          <strong>{e.title}</strong>
                          <span>
                            {e.status === 'live'
                              ? t('communities.happeningNow')
                              : whenText(e.starts_at, e.ends_at)}
                            {place && ` · ${place}`}
                          </span>
                        </span>
                        {e.status === 'live' && room && here !== room.id ? (
                          joinButton(
                            room,
                            t('communities.joinIn', { title: e.title, name: room.name }),
                            false,
                          )
                        ) : (
                          <button
                            type="button"
                            className="icon-button home-event-star"
                            aria-label={`${t('communities.iMInterested')}: ${e.title}`}
                            title={t('communities.iMInterested')}
                            aria-pressed={mine}
                            onClick={() => void interest(e, !mine)}
                          >
                            <Icon name="star" />
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}
          </div>
        </div>
      </div>
    </>
  )
}

/** A text channel: its newest message in two lines. The whole card opens it. */
function ChannelCard({
  channel: c,
  to,
  unread,
  mentions,
  preview,
}: {
  channel: Channel
  to: string
  unread: number
  mentions: number
  /** Undefined until it is opened, null with no message yet. */
  preview?: Newest
}) {
  useToday()
  const { t } = useTranslation()
  return (
    <li className="catch-up-card">
      <div className="catch-up-head">
        <span className="lobby-icon">
          <Icon name={channelIcon(c)} />
        </span>
        <Link to={to} className="catch-up-title">
          <strong>{c.name}</strong>
        </Link>
        {(unread > 0 || mentions > 0) && (
          <span className={mentions > 0 ? 'catch-up-count mention' : 'catch-up-count'}>
            <span aria-hidden="true">{mentions > 0 ? `@${few(mentions)}` : few(unread)}</span>
            <span className="visually-hidden">
              {mentions > 0
                ? t('communities.mentions', { count: mentions })
                : t('communities.unread', { count: unread })}
            </span>
          </span>
        )}
      </div>
      {/* Two lines high from the start, so nothing moves (ADR 0078). */}
      <div className="catch-up-words">
        {preview === undefined && (
          <p className="catch-up-preview pending" aria-hidden="true">
            <span className="skeleton-bar" />
          </p>
        )}
        {preview === null && <p className="catch-up-preview muted">{t('stats.noMessagesYet')}</p>}
        {preview && preview !== 'failed' && (
          <p className="catch-up-preview arrived">
            <strong>{preview.who}</strong> {afterName(preview)}
          </p>
        )}
      </div>
      {preview !== null && (
        <div className="catch-up-foot">
          {preview && preview !== 'failed' && <time dateTime={preview.at}>{sent(preview.at)}</time>}
        </div>
      )}
    </li>
  )
}

/**
 * The channels' newest messages, opened on this device as on Home (ADR 0056):
 * the ones seen last time show at once (in memory only, ADR 0080), and each is
 * asked for again when the lobby opens and when its unread count changes.
 */
function usePreviews(
  communityId: string,
  currentUserId: string,
  channels: { id: string; count: number }[],
) {
  type Previews = Record<string, Newest>
  const key = lobbyPreviewsKey(communityId)
  const [previews, setPreviews] = useState<Previews>(() => recall<Previews>(key) ?? {})
  const [asked] = useState(() => new Map<string, { count: number }>())
  const wanted = channels.map((c) => `${c.id}:${c.count}`).join(' ')
  // Changed without a new message (ADR 0215): edited, deleted, or whoever
  // wrote it has another name.
  const [again, setAgain] = useState(0)
  useUserEvents((event, payload) => {
    if (event === 'message_changed') asked.delete((payload as { channel_id: string }).channel_id)
    else if (event === 'person_changed') asked.clear()
    else if (event === 'messages_gone') {
      const { ids, author_id } = payload as Gone
      const gone = new Set(ids)
      const isGone = (p: Newest) => !!p && p !== 'failed' && gone.has(p.id)
      for (const [id, p] of Object.entries(previews)) if (author_id || isGone(p)) asked.delete(id)
      // Its words go at once.
      setPreviews((had) => Object.fromEntries(Object.entries(had).filter(([, p]) => !isGone(p))))
    } else return
    setAgain((n) => n + 1)
  })
  useEffect(() => {
    for (const { id, count } of channels) {
      if (asked.get(id)?.count === count) continue
      const turn = { count }
      asked.set(id, turn)
      const show = (p: Newest) => {
        // A later question's answer is the one to show.
        if (asked.get(id) !== turn) return
        setPreviews((had) => ({ ...had, [id]: p }))
      }
      newest({ kind: 'channel', communityId, channelId: id }, currentUserId).then(show, () =>
        // Not answered: what was there stays.
        setPreviews((had) => (id in had ? had : { ...had, [id]: 'failed' as const })),
      )
    }
    // Only when a channel or its count changes, not on every presence.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, again])
  useEffect(() => keep(key, previews), [key, previews])
  return previews
}

/**
 * The band in the community's colour (ADR 0072): its circles in the two
 * shades and softer ones, the breathing one in the second. The dotted top
 * row keeps the theme's quiet colours. Soft ones are pastel in both themes.
 */
function bandColors(id: string, color?: string | null) {
  const [a, b] = markColors(id, color)
  const soft = (c: string) => `color-mix(in srgb, ${c} 50%, #ffffff)`
  return {
    '--pattern-1': a,
    '--pattern-2': soft(a),
    '--pattern-3': b,
    '--pattern-4': soft(b),
    '--pattern-live': b,
  } as CSSProperties
}
