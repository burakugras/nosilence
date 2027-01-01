// SPDX-License-Identifier: AGPL-3.0-only
import { useToday } from '../../data/today'
import { useTranslation } from 'react-i18next'
import { Awaited } from '../../ui/Awaited'
import { EmptyState } from '../../ui/EmptyState'
import { useState } from 'react'
import type { Channel, Member } from '../../api/communities'
import {
  createEvent,
  deleteEvent,
  endEvent,
  skipEvent,
  setInterest,
  startEvent,
  updateEvent,
  type CommunityEvent,
} from '../../api/events'
import { ApiError } from '../../api/http'
import { FormMessage } from '../../components/Field'
import { Icon } from '../../ui/Icon'
import { formatTime } from '../../ui/dates'
import { Dialog } from '../../ui/Modal'
import { EventForm } from './EventForm'
import { repeatText, whenText } from './eventTime'
import { confirmAction } from '../../ui/confirm'

type Mode = { view: 'list' } | { view: 'new' } | { view: 'edit'; event: CommunityEvent }

/**
 * The community's events (ADR 0045): soonest first, the live ones on top.
 * Everyone can say they are interested; moderators and the owner create,
 * change, start, end and delete them.
 */
export function EventsDialog({
  communityId,
  events,
  missing,
  channels,
  members,
  currentUserId,
  canManage,
  onJoin,
  onChanged,
  onClose,
}: {
  communityId: string
  events: CommunityEvent[]
  /** They are not here yet: on their way, or did not come. */
  missing?: 'waiting' | 'failed'
  channels: Channel[]
  members: Member[]
  currentUserId: string
  canManage: boolean
  onJoin: (channel: Channel) => void
  onChanged: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [mode, setMode] = useState<Mode>({ view: 'list' })
  const [message, setMessage] = useState<string>()
  const voiceChannels = channels.filter((c) => c.kind === 'voice')

  async function act(action: () => Promise<unknown>) {
    setMessage(undefined)
    try {
      await action()
      onChanged()
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : t('communities.somethingWentWrongTryAgain'))
    }
  }

  if (mode.view !== 'list')
    return (
      <Dialog
        title={mode.view === 'new' ? t('communities.newEvent') : t('communities.editEvent')}
        onClose={onClose}
      >
        <EventForm
          event={mode.view === 'edit' ? mode.event : undefined}
          voiceChannels={voiceChannels}
          onCancel={() => setMode({ view: 'list' })}
          onSave={async (fields) => {
            if (mode.view === 'edit') await updateEvent(mode.event.id, fields)
            else await createEvent(communityId, fields)
            onChanged()
            setMode({ view: 'list' })
          }}
        />
      </Dialog>
    )

  const ordered = [...events].sort(
    (a, b) =>
      Number(b.status === 'live') - Number(a.status === 'live') ||
      a.starts_at.localeCompare(b.starts_at),
  )
  const newEvent = (
    <button
      type="button"
      className="events-new"
      onClick={() => setMode({ view: 'new' })}
      disabled={events.length >= 50}
    >
      <Icon name="plus" /> {t('communities.newEvent')}
    </button>
  )
  return (
    <Dialog title={t('communities.events')} onClose={onClose}>
      <div className="events-dialog">
        {/* Empty, the button follows the message, centred (ADR 0077). */}
        {canManage && ordered.length > 0 && newEvent}
        {missing ? (
          <Awaited
            failed={missing === 'failed'}
            again={onChanged}
            kind="cards"
            rows={2}
            className="small"
          />
        ) : ordered.length === 0 ? (
          <EmptyState className="small">
            <p className="muted events-empty">
              {t('communities.noEventsPlanned')}
              {canManage ? t('communities.planOneSoPeopleCan') : ''}
            </p>
            {canManage && newEvent}
          </EmptyState>
        ) : (
          <ul className="event-cards" aria-label={t('communities.events')}>
            {ordered.map((e) => (
              <EventCard
                key={e.id}
                event={e}
                channel={channels.find((c) => c.id === e.channel_id)}
                members={members}
                currentUserId={currentUserId}
                canManage={canManage}
                onJoin={(c) => {
                  onJoin(c)
                  onClose()
                }}
                onInterest={(on) => void act(() => setInterest(e.id, on))}
                onEdit={() => setMode({ view: 'edit', event: e })}
                onStart={() => void act(() => startEvent(e.id, e.starts_at))}
                onEnd={() => void act(() => endEvent(e.id, e.starts_at))}
                onSkip={() => void act(() => skipEvent(e.id, e.starts_at))}
                onDelete={async () => {
                  if (
                    await confirmAction(
                      t('communities.delete', { title: e.title }),
                      t('ui.deleteIt'),
                    )
                  )
                    void act(() => deleteEvent(e.id))
                }}
              />
            ))}
          </ul>
        )}
        <FormMessage text={message} reserve={false} />
      </div>
    </Dialog>
  )
}

function EventCard({
  event,
  channel,
  members,
  currentUserId,
  canManage,
  onJoin,
  onInterest,
  onEdit,
  onStart,
  onEnd,
  onSkip,
  onDelete,
}: {
  event: CommunityEvent
  channel: Channel | undefined
  members: Member[]
  currentUserId: string
  canManage: boolean
  onJoin: (channel: Channel) => void
  onInterest: (on: boolean) => void
  onEdit: () => void
  onStart: () => void
  onEnd: () => void
  onSkip: () => void
  onDelete: () => void
}) {
  useToday()
  const { t } = useTranslation()
  const repeats = repeatText(event)
  const live = event.status === 'live'
  const mine = event.interested.includes(currentUserId)
  // The user first, as "you" (ADR 0088), then the others by name.
  const names = [
    ...(mine ? [t('communities.youInList')] : []),
    ...event.interested
      .filter((id) => id !== currentUserId)
      .map((id) => members.find((m) => m.user_id === id)?.display_name)
      .filter((n): n is string => !!n),
  ]
  const who =
    names.length <= 3
      ? names.join(', ')
      : t('communities.namesAndMore', {
          names: names.slice(0, 3).join(', '),
          count: names.length - 3,
        })
  return (
    <li className={live ? 'event-card live' : 'event-card'} aria-label={event.title}>
      <p className="event-when">
        {live ? (
          <span className="event-now">
            <span className="event-dot" aria-hidden="true" />
            {t('communities.happeningNow')}
          </span>
        ) : (
          <Icon name="calendar" />
        )}
        {!live && whenText(event.starts_at, event.ends_at)}
        {live && (
          <span className="muted">
            {' '}
            {t('communities.until', { value: formatTime(event.end_at) })}
          </span>
        )}
      </p>
      <h3 className="event-title">{event.title}</h3>
      {repeats && (
        <p className="event-repeat">
          <Icon name="repeat" />
          {repeats}
        </p>
      )}
      <p className="event-place">
        {event.channel_id ? (
          <>
            <Icon name="speaker" />
            {channel?.name ?? t('communities.aVoiceChannel')}
          </>
        ) : event.location ? (
          <>
            <Icon name="place" />
            {event.location}
          </>
        ) : (
          <span className="muted">{t('communities.noPlaceItsVoiceChannel')}</span>
        )}
      </p>
      {event.description && <p className="event-description">{event.description}</p>}
      <div className="event-footer">
        <span className="event-interested" title={names.join(', ') || undefined}>
          <Icon name="star" />
          {names.length === 0
            ? t('communities.noOneInterestedYet')
            : t('communities.interestedWho', { count: names.length, who })}
        </span>
        <span className="event-actions">
          {live && channel && (
            <button type="button" className="event-join" onClick={() => onJoin(channel)}>
              {t('home.join')}
            </button>
          )}
          <button
            type="button"
            className={mine ? 'secondary event-interest on' : 'secondary event-interest'}
            aria-pressed={mine}
            onClick={() => onInterest(!mine)}
          >
            {mine ? t('communities.interested') : t('communities.iMInterested')}
          </button>
        </span>
      </div>
      {canManage && (
        <div className="event-manage">
          {/* Starting or ending first and filled: the step the moderator
              takes on the day. The rest quieter, deleting last (ADR 0088). */}
          <div className="event-manage-tools">
            {live ? (
              <button type="button" className="event-manage-main" onClick={onEnd}>
                <Icon name="stop" />
                {repeats ? t('communities.endThisTime') : t('communities.endEvent')}
              </button>
            ) : (
              <button type="button" className="event-manage-main" onClick={onStart}>
                <Icon name="play" />
                {t('communities.startNow')}
              </button>
            )}
            <button type="button" className="secondary" onClick={onEdit}>
              <Icon name="edit" />
              {t('communities.edit')}
            </button>
            {repeats && !live && (
              <button type="button" className="secondary" onClick={onSkip}>
                {t('communities.skipThisTime')}
              </button>
            )}
          </div>
          <button type="button" className="quiet-danger event-delete" onClick={onDelete}>
            <Icon name="trash" />
            {t('communities.delete2')}
          </button>
        </div>
      )}
    </li>
  )
}
