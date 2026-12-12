// SPDX-License-Identifier: AGPL-3.0-only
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

type Mode = { view: 'list' } | { view: 'new' } | { view: 'edit'; event: CommunityEvent }

/**
 * The community's events (ADR 0045): soonest first, the live ones on top.
 * Everyone can say they are interested; moderators and the owner create,
 * change, start, end and delete them.
 */
export function EventsDialog({
  communityId,
  events,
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
  channels: Channel[]
  members: Member[]
  currentUserId: string
  canManage: boolean
  onJoin: (channel: Channel) => void
  onChanged: () => void
  onClose: () => void
}) {
  const [mode, setMode] = useState<Mode>({ view: 'list' })
  const [message, setMessage] = useState<string>()
  const voiceChannels = channels.filter((c) => c.kind === 'voice')

  async function act(action: () => Promise<unknown>) {
    setMessage(undefined)
    try {
      await action()
      onChanged()
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : 'Something went wrong. Try again.')
    }
  }

  if (mode.view !== 'list')
    return (
      <Dialog title={mode.view === 'new' ? 'New event' : 'Edit event'} onClose={onClose}>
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
      <Icon name="plus" /> New event
    </button>
  )
  return (
    <Dialog title="Events" onClose={onClose}>
      <div className="events-dialog">
        {/* Empty, the button follows the message, centred (ADR 0077). */}
        {canManage && ordered.length > 0 && newEvent}
        {ordered.length === 0 ? (
          <EmptyState className="small">
            <p className="muted events-empty">
              No events planned.
              {canManage ? ' Plan one so people can make time for it.' : ''}
            </p>
            {canManage && newEvent}
          </EmptyState>
        ) : (
          <ul className="event-cards" aria-label="Events">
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
                onStart={() => void act(() => startEvent(e.id))}
                onEnd={() => void act(() => endEvent(e.id))}
                onSkip={() => void act(() => skipEvent(e.id))}
                onDelete={() => {
                  if (window.confirm(`Delete "${e.title}"?`)) void act(() => deleteEvent(e.id))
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
  const repeats = repeatText(event)
  const live = event.status === 'live'
  const mine = event.interested.includes(currentUserId)
  const names = event.interested
    .map((id) => members.find((m) => m.user_id === id)?.display_name)
    .filter((n): n is string => !!n)
  const who =
    names.length <= 3
      ? names.join(', ')
      : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`
  return (
    <li className={live ? 'event-card live' : 'event-card'} aria-label={event.title}>
      <p className="event-when">
        {live ? (
          <span className="event-now">
            <span className="event-dot" aria-hidden="true" />
            Happening now
          </span>
        ) : (
          <Icon name="calendar" />
        )}
        {!live && whenText(event.starts_at, event.ends_at)}
        {live && <span className="muted"> · until {formatTime(event.end_at)}</span>}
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
            {channel?.name ?? 'A voice channel'}
          </>
        ) : event.location ? (
          <>
            <Icon name="place" />
            {event.location}
          </>
        ) : (
          <span className="muted">No place: its voice channel was deleted</span>
        )}
      </p>
      {event.description && <p className="event-description">{event.description}</p>}
      <div className="event-footer">
        <span className="event-interested" title={names.join(', ') || undefined}>
          <Icon name="star" />
          {names.length === 0 ? 'No one interested yet' : `${names.length} interested: ${who}`}
        </span>
        <span className="event-actions">
          {live && channel && (
            <button type="button" className="event-join" onClick={() => onJoin(channel)}>
              Join
            </button>
          )}
          <button
            type="button"
            className={mine ? 'secondary event-interest on' : 'secondary event-interest'}
            aria-pressed={mine}
            onClick={() => onInterest(!mine)}
          >
            {mine ? 'Interested' : "I'm interested"}
          </button>
        </span>
      </div>
      {canManage && (
        <div className="event-manage">
          <button type="button" className="link-button" onClick={onEdit}>
            Edit
          </button>
          {live ? (
            <button type="button" className="link-button" onClick={onEnd}>
              {repeats ? 'End this time' : 'End event'}
            </button>
          ) : (
            <button type="button" className="link-button" onClick={onStart}>
              Start now
            </button>
          )}
          {repeats && !live && (
            <button type="button" className="link-button" onClick={onSkip}>
              Skip this time
            </button>
          )}
          <button type="button" className="link-button danger-link" onClick={onDelete}>
            Delete
          </button>
        </div>
      )}
    </li>
  )
}
