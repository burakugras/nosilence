// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
/**
 * A community's lobby (ADR 0055): what opens when no channel is picked. A
 * band of shapes in the community's colours with its name; over it, the room
 * where people are talking now, with who is there and Join; below, every
 * room and channel and what is planned. The interface stays calm; the colour
 * is in the band.
 */
import type { CSSProperties, ReactNode } from 'react'
import type { Channel } from '../api/communities'
import { FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { Avatar } from '../ui/Avatar'
import { CommunityMark } from '../ui/CommunityMark'
import { PatternBand } from '../ui/PatternBand'
import { markColors } from '../ui/colors'
import { Icon } from '../ui/Icon'
import { useCallState } from '../voice/callState'
import { channelOf } from '../voice/call'
import { useCommunity } from './communityContext'
import { whenText } from './events/eventTime'
import { useCommunityEvents } from './events/eventsStore'
import { useJoinVoice } from './useJoinVoice'
import { StreamSlot } from '../voice/StreamSlot'

export function CommunityLobby({ header }: { header: ReactNode }) {
  const { t } = useTranslation()
  const view = useCommunity()
  const { community, channels, presence, members, unread, mentions, live } = view
  const { call, joining, message, joinChannel } = useJoinVoice(community)
  const { speaking } = useCallState()
  const { events } = useCommunityEvents(community.id, live)

  const people = [...presence.values()]
  const inRoom = (c: Channel) => people.filter((p) => p.voice_channel_id === c.id)
  const voice = channels.filter((c) => c.kind === 'voice')
  const text = channels.filter((c) => c.kind === 'text')
  // The room with the most people; with nobody talking, the first one.
  const busiest = [...voice].sort((a, b) => inRoom(b).length - inRoom(a).length)[0]
  const here = busiest ? inRoom(busiest) : []
  const talking = people.filter((p) => p.voice_channel_id).length
  const upcoming = events.slice(0, 3)
  // A live event in a voice channel is joined from its row, as a room is
  // (ADR 0088); otherwise the row says what it is.
  const eventTag = (event: (typeof events)[number]) => {
    const room = event.status === 'live' ? voice.find((c) => c.id === event.channel_id) : undefined
    if (!room) return <span className="lobby-tag">{t('communities.event')}</span>
    if (channelOf(call)?.id === room.id)
      return <span className="lobby-tag">{t('communities.inCall')}</span>
    return (
      <button
        type="button"
        className="lobby-tag action"
        aria-label={t('communities.joinIn', { title: event.title, name: room.name })}
        disabled={joining !== undefined}
        onClick={() => void joinChannel(room)}
      >
        {t('communities.join')}
      </button>
    )
  }

  return (
    <>
      {header}
      <StreamSlot />
      <div className="main-scroll lobby">
        <div className="lobby-band" style={bandColors(community.id, community.color)}>
          <PatternBand />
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
        </div>

        {busiest && (
          <section
            className="lobby-live"
            aria-label={here.length ? t('communities.liveNow') : t('communities.voice')}
          >
            <div className="lobby-live-top">
              {here.length > 0 ? (
                <span className="lobby-pill live">
                  <span className="dot" aria-hidden="true" />
                  {t('communities.live')}
                </span>
              ) : (
                <span className="lobby-pill">{t('communities.quiet')}</span>
              )}
              <h2>{busiest.name}</h2>
              <span className="muted">
                {here.length
                  ? t('communities.peopleHere', { count: here.length })
                  : t('communities.nobodyIsHereYetStart')}
              </span>
            </div>
            <div className="lobby-live-bottom">
              <ul
                className="lobby-people"
                aria-label={t('communities.talkingInNow', { name: busiest.name })}
              >
                {here.map((p) => (
                  <li key={p.id} className={speaking.includes(p.id) ? 'speaking' : undefined}>
                    <Avatar id={p.id} name={p.display_name} avatar={p.avatar} size="small" />
                    {p.display_name}
                  </li>
                ))}
              </ul>
              <Link to={`/c/${community.id}/${busiest.id}`} className="lobby-open">
                {t('communities.openRoom')}
              </Link>
              {channelOf(call)?.id === busiest.id ? (
                <span className="lobby-pill">{t('communities.youAreHere')}</span>
              ) : (
                <button
                  type="button"
                  className="lobby-join"
                  disabled={joining !== undefined}
                  onClick={() => void joinChannel(busiest)}
                >
                  {joining === busiest.id ? t('communities.joining') : t('communities.joinRoom')}
                </button>
              )}
            </div>
            <FormMessage reserve={false} text={message} />
          </section>
        )}

        <section className="lobby-list" aria-labelledby="lobby-rooms">
          <h2 id="lobby-rooms" className="lobby-label">
            {t('communities.roomsAndChannels')}{' '}
            <span className="lobby-count">{channels.length}</span>
          </h2>
          <ul>
            {voice.map((c) => {
              const n = inRoom(c).length
              return (
                <li key={c.id}>
                  <Icon name="speaker" />
                  <Link to={`/c/${community.id}/${c.id}`} className="lobby-row-name">
                    {c.name}
                    <span className="muted">
                      {n
                        ? t('communities.liveTalking', { n })
                        : t('communities.voiceSeats', { capacity: c.capacity })}
                    </span>
                  </Link>
                  {channelOf(call)?.id === c.id ? (
                    <span className="lobby-tag">{t('communities.inCall')}</span>
                  ) : (
                    <button
                      type="button"
                      className="lobby-tag action"
                      aria-label={t('communities.joinFromTheLobby', { name: c.name })}
                      disabled={joining !== undefined}
                      onClick={() => void joinChannel(c)}
                    >
                      {t('communities.join')}
                    </button>
                  )}
                </li>
              )
            })}
            {text.map((c) => {
              const count = unread[c.id] ?? 0
              const mentioned = mentions[c.id] ?? 0
              return (
                <li key={c.id}>
                  <Icon name="hash" />
                  <Link to={`/c/${community.id}/${c.id}`} className="lobby-row-name">
                    {c.name}
                    <span className="muted">
                      {mentioned
                        ? t('communities.mentions', { count: mentioned })
                        : count
                          ? t('communities.unread', { count })
                          : t('communities.text')}
                    </span>
                  </Link>
                  <span className="lobby-tag">{t('communities.text')}</span>
                </li>
              )
            })}
            {upcoming.map((e) => (
              <li key={e.id}>
                <Icon name="calendar" />
                <span className="lobby-row-name">
                  {e.title}
                  <span className="muted">
                    {e.status === 'live'
                      ? t('communities.happeningNow')
                      : whenText(e.starts_at, e.ends_at)}
                  </span>
                </span>
                {eventTag(e)}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  )
}

/**
 * The band in the community's colour (ADR 0072): its circles in the two
 * shades and softer ones, the breathing one in the second. The dotted top
 * rows keep the theme's quiet colours. Soft ones are pastel in both themes.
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
