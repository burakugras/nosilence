// SPDX-License-Identifier: AGPL-3.0-only
import { serverNow } from '../data/clock'
import { useTranslation } from 'react-i18next'
import { useEffect, useId, useState } from 'react'
import type { Message, Poll } from '../api/messages'
import { Avatar } from '../ui/Avatar'
import { Icon } from '../ui/Icon'
import { groupState, groupWhen } from './groups'

export type GroupPerson = { id: string; display_name: string; avatar?: number | null }

/**
 * A group post (ADR 0118): the game, the note, when, and a place for each
 * person, filled from its author on. Join and Leave for the others, Close for
 * its author (or a moderator). Closed two hours after its start.
 */
export function GroupView({
  message,
  me,
  personOf,
  canJoin,
  canEnd,
  onJoin,
  onEnd,
}: {
  message: Message & { poll: Poll }
  me: string
  personOf: (id: string) => GroupPerson | undefined
  canJoin: boolean
  canEnd: boolean
  onJoin: (join: boolean) => void
  onEnd: () => void
}) {
  const { t } = useTranslation()
  const titleId = useId()
  // The line about when, counted each minute.
  const [now, setNow] = useState(() => serverNow())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(serverNow()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const { poll } = message
  const author = message.author?.id
  const state = groupState(poll, message.poll_votes, author, now)
  const mine = author === me
  const joined = !mine && state.people.includes(me)
  const note = poll.choices?.[0]
  const empty = Math.max(0, state.size - state.people.length)

  return (
    <div
      className={state.ended ? 'group-post ended' : 'group-post'}
      role="group"
      aria-labelledby={titleId}
    >
      <div className="group-post-head">
        <span className="group-post-label">
          <Icon name="gamepad" />
          {t('groups.lookingForAGroup')}
        </span>
        <span className={state.full ? 'group-count full' : 'group-count'}>
          {t('groups.count', { count: state.people.length, size: state.size })}
        </span>
      </div>
      <h3 id={titleId} className="group-game">
        {message.text}
      </h3>
      {note && <p className="group-note">{note}</p>}
      <p className="group-when">
        <Icon name="clock" />
        {groupWhen(poll, now)}
      </p>
      <ul className="group-seats" aria-label={t('groups.peopleInIt')}>
        {state.people.map((id, i) => {
          const p = id === author ? message.author : personOf(id)
          const name = p?.display_name ?? t('groups.someone')
          return (
            <li key={id} title={i === 0 ? t('groups.host', { name }) : name}>
              <Avatar id={id} name={name} avatar={p?.avatar ?? null} size="small" />
              <span className="visually-hidden">{i === 0 ? t('groups.host', { name }) : name}</span>
            </li>
          )
        })}
        {Array.from({ length: empty }, (_, i) => (
          <li key={`open-${i}`} className="group-seat-open" aria-hidden="true" />
        ))}
        {empty > 0 && (
          <li className="visually-hidden">{t('groups.openPlaces', { count: empty })}</li>
        )}
      </ul>
      {!state.ended && (canEnd || !mine) && (
        <div className="group-actions">
          {!mine &&
            (joined ? (
              <button
                type="button"
                className="secondary"
                disabled={!canJoin}
                onClick={() => onJoin(false)}
              >
                {t('groups.leave')}
              </button>
            ) : (
              <button type="button" disabled={!canJoin || state.full} onClick={() => onJoin(true)}>
                {state.full ? t('groups.full') : t('groups.join')}
              </button>
            ))}
          {canEnd && (
            <button type="button" className="link-button" onClick={onEnd}>
              {t('groups.close')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
