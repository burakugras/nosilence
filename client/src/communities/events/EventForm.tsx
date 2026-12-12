// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type FormEvent } from 'react'
import type { Channel } from '../../api/communities'
import type { CommunityEvent, EventFields, Repeat } from '../../api/events'
import { ApiError } from '../../api/http'
import { FormMessage } from '../../components/Field'
import {
  dateField,
  deviceZone,
  endAfter,
  moment,
  nextHour,
  repeatChoices,
  timeField,
} from './eventTime'

const MAX_TITLE = 100
const MAX_DESCRIPTION = 1000
const MAX_LOCATION = 100

/**
 * A new event or changes to one (ADR 0045): a title, where (one of the
 * community's voice channels or a place written out), the day, the start and
 * an optional end (earlier than the start means the next day), a description.
 * A started event keeps its start. It may repeat (ADR 0066), on the clock of
 * the device's time zone (or the one it already follows), until a last day.
 */
export function EventForm({
  event,
  voiceChannels,
  onSave,
  onCancel,
}: {
  event?: CommunityEvent
  voiceChannels: Channel[]
  onSave: (fields: EventFields) => Promise<void>
  onCancel: () => void
}) {
  const live = event?.status === 'live'
  const start0 = event ? new Date(event.starts_at) : nextHour()
  const [title, setTitle] = useState(event?.title ?? '')
  const [where, setWhere] = useState<'voice' | 'elsewhere'>(
    event && !event.channel_id && event.location ? 'elsewhere' : 'voice',
  )
  const [channelId, setChannelId] = useState(event?.channel_id ?? voiceChannels[0]?.id ?? '')
  const [location, setLocation] = useState(event?.location ?? '')
  const [date, setDate] = useState(dateField(start0))
  const [startTime, setStartTime] = useState(timeField(start0))
  const [endTime, setEndTime] = useState(event?.ends_at ? timeField(new Date(event.ends_at)) : '')
  const [description, setDescription] = useState(event?.description ?? '')
  const [repeat, setRepeat] = useState<Repeat | ''>(event?.repeat ?? '')
  const [until, setUntil] = useState(event?.repeat_until ?? '')
  const zone = event?.time_zone ?? deviceZone()
  // The choices name the weekday of the time being chosen.
  const shownStart = (live && event ? new Date(event.starts_at) : moment(date, startTime)) ?? start0
  const [message, setMessage] = useState<string>()
  const [saving, setSaving] = useState(false)

  function problem(): string | EventFields {
    if (!title.trim()) return 'Give the event a title.'
    if (where === 'voice' && !channelId) return 'Choose a voice channel.'
    if (where === 'elsewhere' && !location.trim()) return 'Write where it is.'
    const start = live && event ? new Date(event.starts_at) : moment(date, startTime)
    if (!start) return 'Choose the day and the start time.'
    if (!live && start.getTime() < Date.now() - 60_000) return 'The start is in the past.'
    const end = endTime ? endAfter(start, endTime) : undefined
    if (repeat && until && until < dateField(start)) return 'The last day is before the first.'
    return {
      title: title.trim(),
      description: description.trim() || null,
      channel_id: where === 'voice' ? channelId : null,
      location: where === 'elsewhere' ? location.trim() : null,
      starts_at: start.toISOString(),
      ends_at: end ? end.toISOString() : null,
      repeat: repeat || null,
      time_zone: repeat ? zone : null,
      repeat_until: repeat && until ? until : null,
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const fields = problem()
    if (typeof fields === 'string') return setMessage(fields)
    setSaving(true)
    setMessage(undefined)
    try {
      await onSave(fields)
    } catch (error) {
      setMessage(
        error instanceof ApiError
          ? (error.field('starts_at') && `The start ${error.field('starts_at')}.`) ||
              (error.field('ends_at') && `The end ${error.field('ends_at')}.`) ||
              (error.field('repeat_until') && `The last day ${error.field('repeat_until')}.`) ||
              error.field('location') ||
              error.message
          : 'Could not save the event.',
      )
      setSaving(false)
    }
  }

  return (
    <form className="stack-form event-form" onSubmit={(e) => void submit(e)}>
      <label>
        Title
        <input
          value={title}
          maxLength={MAX_TITLE}
          placeholder="Game night"
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <fieldset className="event-where">
        <legend>Where</legend>
        <label className="radio-label">
          <input
            type="radio"
            name="event-where"
            checked={where === 'voice'}
            disabled={voiceChannels.length === 0}
            onChange={() => setWhere('voice')}
          />
          In a voice channel
        </label>
        {where === 'voice' && (
          <select
            aria-label="Voice channel"
            value={channelId}
            onChange={(e) => setChannelId(e.target.value)}
          >
            {voiceChannels.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
        <label className="radio-label">
          <input
            type="radio"
            name="event-where"
            checked={where === 'elsewhere'}
            onChange={() => setWhere('elsewhere')}
          />
          Somewhere else
        </label>
        {where === 'elsewhere' && (
          <input
            aria-label="Place"
            value={location}
            maxLength={MAX_LOCATION}
            placeholder="Café Moda, or a link"
            onChange={(e) => setLocation(e.target.value)}
          />
        )}
      </fieldset>
      <div className="event-times">
        <label>
          Day
          <input
            type="date"
            value={date}
            disabled={live}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          Starts
          <input
            type="time"
            value={startTime}
            disabled={live}
            onChange={(e) => setStartTime(e.target.value)}
          />
        </label>
        <label>
          Ends (optional)
          <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
        </label>
      </div>
      <div className="event-times">
        <label className="event-repeat-choice">
          Repeats
          <select value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat | '')}>
            <option value="">Does not repeat</option>
            {repeatChoices(shownStart, zone).map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        {repeat && (
          <label>
            Last day (optional)
            <input
              type="date"
              value={until}
              min={dateField(shownStart)}
              onChange={(e) => setUntil(e.target.value)}
            />
          </label>
        )}
      </div>
      <p className="muted event-hint">
        {live
          ? 'It has started: its start stays.'
          : repeat
            ? 'Each time starts by itself; when one ends, the next is planned.'
            : 'Without an end it ends three hours after it starts. It starts by itself.'}
      </p>
      <label>
        Description (optional)
        <textarea
          rows={3}
          value={description}
          maxLength={MAX_DESCRIPTION}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" disabled={saving}>
          {saving ? 'Saving…' : event ? 'Save' : 'Create event'}
        </button>
      </div>
      <FormMessage text={message} reserve={false} />
    </form>
  )
}
