// SPDX-License-Identifier: AGPL-3.0-only
import { serverNow } from '../../data/clock'
import { useTranslation } from 'react-i18next'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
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
  whenText,
} from './eventTime'
import { Icon } from '../../ui/Icon'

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
/** The fields a problem can belong to. */
type Slot = 'title' | 'place' | 'start' | 'end' | 'until'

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
  const { t } = useTranslation()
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
  // A problem with one field shows under it, and the field takes the focus.
  const [invalid, setInvalid] = useState<{ slot: Slot; text: string }>()
  const fields = useRef<Partial<Record<Slot, HTMLElement | null>>>({})
  const [saving, setSaving] = useState(false)
  const id = useId()
  const errorId = `${id}-error`

  useEffect(() => {
    if (invalid) fields.current[invalid.slot]?.focus()
  }, [invalid])

  /** Props for the field `slot`: its element, and whether it is the wrong one. */
  const field = (slot: Slot) => ({
    ref: (el: HTMLElement | null) => {
      fields.current[slot] = el
    },
    ...(invalid?.slot === slot ? { 'aria-invalid': true, 'aria-describedby': errorId } : {}),
  })
  const errorFor = (...slots: Slot[]) =>
    invalid && slots.includes(invalid.slot) ? (
      <p id={errorId} className="field-error" role="alert">
        {invalid.text}
      </p>
    ) : null

  function problem(): { slot: Slot; text: string } | EventFields {
    const wrong = (slot: Slot, text: string) => ({ slot, text })
    if (!title.trim()) return wrong('title', t('communities.giveTheEventATitle'))
    if (where === 'voice' && !channelId) return wrong('place', t('communities.chooseAVoiceChannel'))
    if (where === 'elsewhere' && !location.trim())
      return wrong('place', t('communities.writeWhereItIs'))
    const start = live && event ? new Date(event.starts_at) : moment(date, startTime)
    if (!start) return wrong('start', t('communities.chooseTheDayAndThe'))
    if (!live && start.getTime() < serverNow() - 60_000)
      return wrong('start', t('communities.theStartIsInThe'))
    const end = endTime ? endAfter(start, endTime) : undefined
    if (repeat && until && until < dateField(start))
      return wrong('until', t('communities.theLastDayIsBefore'))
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
    const found = problem()
    setMessage(undefined)
    if ('slot' in found) return setInvalid(found)
    setInvalid(undefined)
    setSaving(true)
    try {
      await onSave(found)
    } catch (error) {
      const at = error instanceof ApiError ? serverProblem(error) : undefined
      if (at) setInvalid(at)
      else
        setMessage(
          error instanceof ApiError ? error.message : t('communities.couldNotSaveTheEvent'),
        )
      setSaving(false)
    }
  }

  /** A field the server turned down, said under that field. */
  function serverProblem(error: ApiError): { slot: Slot; text: string } | undefined {
    const starts = error.field('starts_at')
    if (starts) return { slot: 'start', text: t('communities.startError', { error: starts }) }
    const ends = error.field('ends_at')
    if (ends) return { slot: 'end', text: t('communities.endError', { error: ends }) }
    const last = error.field('repeat_until')
    if (last) return { slot: 'until', text: t('communities.lastDayError', { error: last }) }
    const place = error.field('location')
    if (place) return { slot: 'place', text: place }
    return undefined
  }

  // The chosen time in words, as the events list will say it.
  const summaryStart = live && event ? new Date(event.starts_at) : moment(date, startTime)
  const summaryEnd = summaryStart && endTime ? endAfter(summaryStart, endTime) : undefined
  const summary = summaryStart
    ? whenText(summaryStart.toISOString(), summaryEnd?.toISOString() ?? null)
    : undefined

  return (
    <form className="stack-form event-form" onSubmit={(e) => void submit(e)}>
      {/* What, where, when and details (ADR 0082). */}
      <section className="event-section" aria-labelledby={`${id}-what`}>
        <h3 className="event-section-title" id={`${id}-what`}>
          {t('communities.what')}
        </h3>
        <label>
          {t('communities.title')}
          <input
            {...field('title')}
            value={title}
            maxLength={MAX_TITLE}
            placeholder={t('communities.gameNight')}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        {errorFor('title')}
      </section>
      <section className="event-section" aria-labelledby={`${id}-where`}>
        <h3 className="event-section-title" id={`${id}-where`}>
          {t('communities.where')}
        </h3>
        <div className="event-where-cards" role="radiogroup" aria-labelledby={`${id}-where`}>
          <label
            className={
              'level-card' +
              (where === 'voice' ? ' on' : '') +
              (voiceChannels.length === 0 ? ' disabled' : '')
            }
          >
            <input
              type="radio"
              name="event-where"
              checked={where === 'voice'}
              disabled={voiceChannels.length === 0}
              aria-label={t('communities.inAVoiceChannel')}
              aria-describedby={`${id}-voice-hint`}
              onChange={() => setWhere('voice')}
            />
            <Icon name="speaker" />
            <span className="level-text">
              <span className="level-label">{t('communities.inAVoiceChannel')}</span>
              <span className="level-hint" id={`${id}-voice-hint`}>
                {t('communities.joinedFromTheEvent')}
              </span>
            </span>
          </label>
          <label className={where === 'elsewhere' ? 'level-card on' : 'level-card'}>
            <input
              type="radio"
              name="event-where"
              checked={where === 'elsewhere'}
              aria-label={t('communities.somewhereElse')}
              aria-describedby={`${id}-else-hint`}
              onChange={() => setWhere('elsewhere')}
            />
            <Icon name="place" />
            <span className="level-text">
              <span className="level-label">{t('communities.somewhereElse')}</span>
              <span className="level-hint" id={`${id}-else-hint`}>
                {t('communities.aPlaceOrALink')}
              </span>
            </span>
          </label>
        </div>
        {where === 'voice' ? (
          <select
            {...field('place')}
            aria-label={t('communities.voiceChannel')}
            value={channelId}
            onChange={(e) => setChannelId(e.target.value)}
          >
            {voiceChannels.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        ) : (
          <input
            {...field('place')}
            aria-label={t('communities.place')}
            value={location}
            maxLength={MAX_LOCATION}
            placeholder={t('communities.cafModaOrALink')}
            onChange={(e) => setLocation(e.target.value)}
          />
        )}
        {errorFor('place')}
      </section>
      <section className="event-section" aria-labelledby={`${id}-when`}>
        <h3 className="event-section-title" id={`${id}-when`}>
          {t('communities.when')}
        </h3>
        <div className="event-times">
          <label>
            {t('communities.day')}
            <input
              type="date"
              value={date}
              disabled={live}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label>
            {t('communities.starts')}
            <input
              {...field('start')}
              type="time"
              value={startTime}
              disabled={live}
              onChange={(e) => setStartTime(e.target.value)}
            />
          </label>
          <label>
            {t('communities.endsOptional')}
            <input
              {...field('end')}
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
          </label>
        </div>
        {errorFor('start', 'end')}
        <div className="event-times">
          <label className="event-repeat-choice">
            {t('communities.repeats')}
            <select value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat | '')}>
              <option value="">{t('communities.doesNotRepeat')}</option>
              {repeatChoices(shownStart, zone).map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          {repeat && (
            <label>
              {t('communities.lastDayOptional')}
              <input
                {...field('until')}
                type="date"
                value={until}
                min={dateField(shownStart)}
                onChange={(e) => setUntil(e.target.value)}
              />
            </label>
          )}
        </div>
        {errorFor('until')}
        <div className="event-summary">
          <Icon name="calendar" />
          <span>
            {summary && <strong>{summary}</strong>}
            <span className="muted">
              {live
                ? t('communities.itHasStartedItsStart')
                : repeat
                  ? t('communities.eachTimeStartsByItself')
                  : endTime
                    ? t('communities.itStartsByItself')
                    : t('communities.withoutAnEndItEnds')}
            </span>
          </span>
        </div>
      </section>
      <section className="event-section" aria-labelledby={`${id}-details`}>
        <h3 className="event-section-title" id={`${id}-details`}>
          {t('communities.details')}
        </h3>
        <label>
          {t('communities.descriptionOptional')}
          <textarea
            rows={3}
            value={description}
            maxLength={MAX_DESCRIPTION}
            placeholder={t('communities.whatToBringWhoIt')}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
      </section>
      <div className="dialog-actions">
        <FormMessage text={message} reserve={false} />
        <button type="button" className="secondary" onClick={onCancel}>
          {t('communities.cancel')}
        </button>
        <button type="submit" disabled={saving}>
          {saving
            ? t('communities.saving')
            : event
              ? t('communities.save')
              : t('communities.createEvent')}
        </button>
      </div>
    </form>
  )
}
