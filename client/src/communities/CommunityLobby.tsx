// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A community's lobby (ADR 0055): what opens when no channel is picked. A
 * band of shapes in the community's colours with its name; over it, the room
 * where people are talking now, with who is there and Join; below, every
 * room and channel and what is planned. The interface stays calm; the colour
 * is in the band.
 */
import type { ReactNode } from 'react'
import type { Channel } from '../api/communities'
import { FormMessage } from '../components/Field'
import { Link } from '../components/Link'
import { Avatar } from '../ui/Avatar'
import { CommunityMark } from '../ui/CommunityMark'
import { Icon } from '../ui/Icon'
import { useCallState } from '../voice/callState'
import { useCommunity } from './communityContext'
import { whenText } from './events/eventTime'
import { useCommunityEvents } from './events/eventsStore'
import { useJoinVoice } from './useJoinVoice'

// The band: rows of circles going off its edges, the lower ones in colour.
const BAND = (() => {
  const circle = (x: number, y: number, r: number) =>
    `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`
  const groups: Record<string, string[]> = {
    d1: [],
    d2: [],
    p1: [],
    p2: [],
    p3: [],
    p4: [],
    live: [],
  }
  const order = ['p4', 'p2', 'd2', 'p1', 'p3', 'p2', 'd1', 'p4', 'p1', 'p3', 'live']
  for (let row = 0; row < 4; row++) {
    const y = 20 + row * 66
    for (let i = -1; i < 11; i++) {
      const x = i * 66 + (row % 2 ? 33 : 0)
      const key = row >= 2 ? order[(i + 1 + row * 3) % order.length] : (i + row) % 2 ? 'd1' : 'd2'
      groups[key].push(circle(x, y, 33))
    }
  }
  return Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.join('')]))
})()

const FILLS: Record<string, string> = {
  d1: 'var(--pattern-dot-1)',
  d2: 'var(--pattern-dot-2)',
  p1: 'var(--pattern-1)',
  p2: 'var(--pattern-2)',
  p3: 'var(--pattern-3)',
  p4: 'var(--pattern-4)',
  live: 'var(--accent)',
}

export function CommunityLobby({ header }: { header: ReactNode }) {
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

  return (
    <>
      {header}
      <div className="main-scroll lobby">
        <div className="lobby-band">
          <svg viewBox="0 0 700 250" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
            {Object.entries(BAND).map(([key, d]) => (
              <path
                key={key}
                d={d}
                style={{ fill: FILLS[key] }}
                className={key === 'live' ? 'breathing' : undefined}
              />
            ))}
          </svg>
          <div className="lobby-name">
            <CommunityMark id={community.id} size="large" />
            <div>
              <span className="lobby-label">Community</span>
              <h1>{community.name}</h1>
              <p>
                {members.length} {members.length === 1 ? 'member' : 'members'} ·{' '}
                {talking ? `${talking} in voice` : 'nobody in voice'}
              </p>
            </div>
          </div>
        </div>

        {busiest && (
          <section className="lobby-live" aria-label={here.length ? 'Live now' : 'Voice'}>
            <div className="lobby-live-top">
              {here.length > 0 ? (
                <span className="lobby-pill live">
                  <span className="dot" aria-hidden="true" />
                  Live
                </span>
              ) : (
                <span className="lobby-pill">Quiet</span>
              )}
              <h2>{busiest.name}</h2>
              <span className="muted">
                {here.length
                  ? `${here.length} ${here.length === 1 ? 'person' : 'people'} here`
                  : 'Nobody is here yet. Start the talk.'}
              </span>
            </div>
            <div className="lobby-live-bottom">
              <ul className="lobby-people" aria-label={`Talking in ${busiest.name} now`}>
                {here.map((p) => (
                  <li key={p.id} className={speaking.includes(p.id) ? 'speaking' : undefined}>
                    <Avatar id={p.id} name={p.display_name} avatar={p.avatar} size="small" />
                    {p.display_name}
                  </li>
                ))}
              </ul>
              <Link to={`/c/${community.id}/${busiest.id}`} className="lobby-open">
                Open chat
              </Link>
              {call?.channel.id === busiest.id ? (
                <span className="lobby-pill">You are here</span>
              ) : (
                <button
                  type="button"
                  className="lobby-join"
                  disabled={joining !== undefined}
                  onClick={() => void joinChannel(busiest)}
                >
                  {joining === busiest.id ? 'Joining…' : 'Join room'}
                </button>
              )}
            </div>
            <FormMessage reserve={false} text={message} />
          </section>
        )}

        <section className="lobby-list" aria-labelledby="lobby-rooms">
          <h2 id="lobby-rooms" className="lobby-label">
            Rooms and channels <span className="lobby-count">{channels.length}</span>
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
                      {n ? `● Live · ${n} talking` : `Voice · ${c.capacity} seats`}
                    </span>
                  </Link>
                  {call?.channel.id === c.id ? (
                    <span className="lobby-tag">In call</span>
                  ) : (
                    <button
                      type="button"
                      className="lobby-tag action"
                      aria-label={`Join ${c.name} from the lobby`}
                      disabled={joining !== undefined}
                      onClick={() => void joinChannel(c)}
                    >
                      Join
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
                        ? `${mentioned} ${mentioned === 1 ? 'mention' : 'mentions'}`
                        : count
                          ? `${count} unread`
                          : 'Text'}
                    </span>
                  </Link>
                  <span className="lobby-tag">Text</span>
                </li>
              )
            })}
            {upcoming.map((e) => (
              <li key={e.id}>
                <Icon name="calendar" />
                <span className="lobby-row-name">
                  {e.title}
                  <span className="muted">
                    {e.status === 'live' ? 'Happening now' : whenText(e.starts_at, e.ends_at)}
                  </span>
                </span>
                <span className="lobby-tag">Event</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  )
}
