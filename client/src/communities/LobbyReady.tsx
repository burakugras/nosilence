// SPDX-License-Identifier: AGPL-3.0-only
/**
 * "I'm here" in the lobby (ADR 0178): a strip that says who would talk now,
 * with the one or two things to do about it. Nobody has to wait in an empty
 * room: say it, and when two are here, one press takes them to a free room.
 */
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import type { Channel } from '../api/communities'
import type { OnlineMember } from '../gateway/types'
import { useMyProfile } from '../presence/myProfile'
import { useBlocked } from '../social/friendsStore'
import { Avatar } from '../ui/Avatar'
import { markColors } from '../ui/colors'
import { formatTime } from '../ui/dates'
import { callPlace, channelOf, useCall } from '../voice/call'
import {
  beReady,
  callOverFrom,
  endMyReady,
  hasSeat,
  noteCalled,
  readyNames,
  readyPeople,
  roomFor,
  useCalledIn,
  useMyReady,
  type Room,
} from '../voice/ready'
import { useCommunity } from './communityContext'

/** Pictures in the strip; the rest are in the words. */
const FACES = 4

export function LobbyReady({
  rooms,
  joining,
  join,
}: {
  rooms: Room[]
  joining: boolean
  join: (channel: Channel) => Promise<boolean>
}) {
  const { t } = useTranslation()
  const { community, presence, live, currentUserId } = useCommunity()
  const call = useCall()
  const mine = useMyReady()
  const called = useCalledIn() === community.id
  const { status } = useMyProfile()
  useBlocked()

  const me = presence.get(currentUserId)
  const waiting = readyPeople(presence.values(), currentUserId)
  // Said here, or on another of the user's devices.
  const until = me?.ready_until ?? (mine?.communityId === community.id ? mine.until : undefined)
  const here = !call && (!!me?.ready_until || mine?.communityId === community.id)
  const inRoom = rooms.find((r) => r.channel.id === (channelOf(call)?.id ?? me?.voice_channel_id))
  const talking = !!call || !!inRoom
  const names = readyNames(waiting)
  const up = t('ready.upForATalk', { names, count: waiting.length })
  const suggested = roomFor(rooms)
  const invisible = status === 'invisible'

  let title = t('ready.areYouUp')
  let line = invisible ? t('ready.invisible') : t('ready.sayIt')
  if (talking) {
    const place = call ? callPlace(call) : inRoom!.channel.name
    title = waiting.length > 0 ? up : t('ready.youAreIn', { place })
    line = t('ready.seeItHere')
    if (waiting.length > 0)
      line =
        !inRoom || !call
          ? t('ready.inAnotherCall', { place })
          : hasSeat(inRoom)
            ? t('ready.callThemLine', { place })
            : t('ready.roomIsFull', { place })
  } else if (here && waiting.length > 0) {
    title = up
    line = !suggested
      ? t('ready.allFull')
      : suggested.people === 0
        ? t('ready.emptyRoom', { room: suggested.channel.name })
        : t('ready.roomWithSeats', { room: suggested.channel.name })
  } else if (here) {
    title = t('ready.youAreHere')
    line = t('ready.weTellYou')
    if (until) line += ' ' + t('ready.endsAt', { time: formatTime(until) })
  } else if (waiting.length > 0) {
    title = up
    line = invisible ? t('ready.invisible') : t('ready.youToo')
  }

  function take(back: boolean) {
    if (!back) return beReady({ communityId: community.id, communityName: community.name })
    if (until) live.endReady(until)
    endMyReady()
  }

  async function goTogether(room: Room) {
    // The others are called once this call is connected (ActiveCall).
    callOverFrom(room.channel.id)
    // Not let in: entering that room later must not call anyone.
    if (!(await join(room.channel))) callOverFrom(null)
  }

  const canCall = !!call && !!inRoom && waiting.length > 0 && hasSeat(inRoom)

  return (
    <section
      className="lobby-ready"
      aria-label={t('ready.whoIsUp')}
      style={{ '--ready': markColors(community.id, community.color)[1] } as CSSProperties}
    >
      <span className="lobby-ready-faces" aria-hidden="true">
        {waiting.slice(0, FACES).map((p: OnlineMember) => (
          <Avatar key={p.id} id={p.id} name={p.display_name} avatar={p.avatar} />
        ))}
        {here && <Avatar id={currentUserId} name={me?.display_name ?? ''} avatar={me?.avatar} />}
        {waiting.length + (here ? 1 : 0) < 2 && <span className="lobby-ready-seat" />}
      </span>
      <div className="lobby-ready-words" aria-live="polite">
        <h2>{title}</h2>
        <p>{line}</p>
      </div>
      {(canCall || !talking) && (
        <div className="lobby-ready-actions">
          {here && waiting.length > 0 && suggested && (
            <button type="button" disabled={joining} onClick={() => void goTogether(suggested)}>
              {t('ready.goTogether')}
            </button>
          )}
          {canCall && (
            <button
              type="button"
              disabled={called}
              onClick={() => {
                live.callReady()
                noteCalled(community.id)
              }}
            >
              {called ? t('ready.called') : t('ready.callOver')}
            </button>
          )}
          {/* One button that changes, so the focus stays on it. */}
          {!talking && (
            <button
              key="here"
              type="button"
              className={here ? 'secondary' : undefined}
              disabled={invisible && !here}
              onClick={() => take(here)}
            >
              {here ? t('ready.neverMind') : t('ready.imHere')}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
