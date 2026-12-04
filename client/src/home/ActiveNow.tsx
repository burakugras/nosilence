// SPDX-License-Identifier: AGPL-3.0-only
import { EmptyState } from '../ui/Illustration'
import { useState } from 'react'
import { ApiError } from '../api/http'
import { FormMessage } from '../components/Field'
import {
  activeChannels,
  namesText,
  useFriendsActivity,
  type ActiveChannel,
} from '../presence/friendsActivity'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { useCall } from '../voice/call'
import { joinVoiceChannel } from './joinVoice'

/** Avatars shown on a card before "+N". */
const SHOWN = 5

/**
 * "Active now" on the home page (ADR 0047): the voice channels friends are in,
 * in communities the user shares with them, with who is there and Join.
 */
export function ActiveNow({ join = joinVoiceChannel }: { join?: typeof joinVoiceChannel }) {
  const cards = activeChannels(useFriendsActivity())
  const call = useCall()
  const [joining, setJoining] = useState<string>()
  const [error, setError] = useState<string>()

  async function onJoin(c: ActiveChannel) {
    setJoining(c.channel_id)
    setError(undefined)
    try {
      await join(c.community_id, c.channel_id)
    } catch (e) {
      setError(
        e instanceof ApiError || e instanceof Error ? e.message : 'Could not join the channel.',
      )
    } finally {
      setJoining(undefined)
    }
  }

  return (
    <section className="home-card" aria-labelledby="active-now">
      <h2 id="active-now">Active now</h2>
      {cards.length === 0 ? (
        <EmptyState scene="quiet" className="small">
          <p className="home-empty">
            It is quiet for now. When a friend joins a voice channel in a community you share, it
            shows here.
          </p>
        </EmptyState>
      ) : (
        <ul className="active-list" aria-label="Friends in voice channels">
          {cards.map((c) => {
            const name = (id: string) => c.people.find((p) => p.id === id)?.display_name ?? ''
            const friends = namesText(c.friends.map(name))
            const here = call?.channel.id === c.channel_id
            return (
              <li key={c.channel_id} className="active-item">
                <div className="active-head">
                  <Icon name="speaker" />
                  <span className="active-where">
                    <strong>{c.channel_name}</strong>
                    <span>{c.community_name}</span>
                  </span>
                  {c.live.length > 0 && (
                    <span className="live-pill" title={`${namesText(c.live.map(name))} sharing`}>
                      LIVE
                    </span>
                  )}
                </div>
                <p className="active-who">{friends}</p>
                <div className="active-foot">
                  <span
                    className="avatar-row"
                    role="img"
                    aria-label={`${c.people.length} in the channel`}
                  >
                    {c.people.slice(0, SHOWN).map((p) => (
                      <Avatar
                        key={p.id}
                        id={p.id}
                        name={p.display_name}
                        avatar={p.avatar}
                        size="small"
                      />
                    ))}
                    {c.people.length > SHOWN && (
                      <span className="avatar-more">+{c.people.length - SHOWN}</span>
                    )}
                  </span>
                  <button
                    type="button"
                    className="active-join"
                    disabled={here || joining !== undefined}
                    aria-label={here ? `In ${c.channel_name}` : `Join ${c.channel_name}`}
                    onClick={() => void onJoin(c)}
                  >
                    {here ? 'Joined' : joining === c.channel_id ? 'Joining…' : 'Join'}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <FormMessage reserve={false} text={error} />
    </section>
  )
}
