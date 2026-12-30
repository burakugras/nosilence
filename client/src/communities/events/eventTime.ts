// SPDX-License-Identifier: AGPL-3.0-only
import { serverDate } from '../../data/clock'
import { currentLanguage, t } from '../../i18n'
import { DATE_LOCALES } from '../../i18n/languages'
/**
 * An event's times (ADR 0045): the form's date and clock fields in the
 * device's time zone, and how a card says when it is.
 */
import type { CommunityEvent, Repeat } from '../../api/events'
import { formatDate, formatTime } from '../../ui/dates'

const pad = (n: number) => String(n).padStart(2, '0')

/** "2026-12-06" and "21:00" for an input, in local time. */
export const dateField = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const timeField = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** A local date and clock time as a moment; undefined if either is empty. */
export function moment(date: string, time: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return undefined
  const [y, m, d] = date.split('-').map(Number)
  const [h, min] = time.split(':').map(Number)
  return new Date(y, m - 1, d, h, min)
}

/** The end on the start's day, or the next day when the clock is not later (21:00–01:00). */
export function endAfter(start: Date, time: string): Date | undefined {
  const end = moment(dateField(start), time)
  if (!end) return undefined
  if (end <= start) end.setDate(end.getDate() + 1)
  return end
}

/** The next whole hour from now: the form's first suggestion. */
export function nextHour(now = serverDate()) {
  const d = new Date(now)
  d.setHours(d.getHours() + 1, 0, 0, 0)
  return d
}

const dayName = (d: Date) =>
  d.toLocaleDateString(DATE_LOCALES[currentLanguage()], { weekday: 'short' })

function dayWord(d: Date, now: Date) {
  const days = Math.round(
    (new Date(d).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000,
  )
  if (days === 0) return t('communities.today')
  if (days === 1) return t('communities.tomorrow')
  if (days > 1 && days < 7) return dayName(d)
  return formatDate(d)
}

/** "Today 21:00–23:00", "Tomorrow 21:00", "Sat 21:00", "8 Jan 2027 21:00". */
export function whenText(startsAt: string, endsAt: string | null, now = serverDate()) {
  const start = new Date(startsAt)
  const text = `${dayWord(start, now)} ${formatTime(start)}`
  if (!endsAt) return text
  const end = new Date(endsAt)
  const sameDay = dateField(start) === dateField(end)
  return sameDay
    ? `${text}–${formatTime(end)}`
    : `${text} – ${dayWord(end, now)} ${formatTime(end)}`
}

// ---- Repeating events (ADR 0066) ----

/** The device's time zone, which a new repeating event follows. */
export const deviceZone = () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  // A device that cannot tell says so with a name no server knows.
  return !zone || zone === 'Etc/Unknown' ? 'UTC' : zone
}

const ORDINAL = ['first', 'second', 'third', 'fourth', 'last'] as const

// Sunday first. Russian weekdays have a gender and "second" follows it
// (второй вторник, вторая среда, второе воскресенье); the other languages have
// no such forms and use the plain one.
const GENDER = ['neuter', undefined, undefined, 'female', undefined, 'female', 'female'] as const

/** The weekday and which one of the month ("second", or "last" for a fifth), in `zone`. */
function weekdayOf(at: Date, zone?: string) {
  const weekday = new Intl.DateTimeFormat(DATE_LOCALES[currentLanguage()], {
    weekday: 'long',
    timeZone: zone,
  }).format(at)
  const day = Number(
    new Intl.DateTimeFormat('en-GB', { day: 'numeric', timeZone: zone }).format(at),
  )
  const english = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: zone }).format(at)
  const context = GENDER[['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(english)]
  return { weekday, nth: t(`communities.nth_${ORDINAL[Math.floor((day - 1) / 7)]}`, { context }) }
}

/** The repeat choices for a first time: "Every week on Tuesday", and so on. */
export function repeatChoices(start: Date, zone?: string): { value: Repeat; label: string }[] {
  const { weekday, nth } = weekdayOf(start, zone)
  return [
    { value: 'daily', label: t('communities.everyDay') },
    { value: 'weekly', label: t('communities.everyWeekOn', { weekday }) },
    { value: 'biweekly', label: t('communities.every2WeeksOn', { weekday }) },
    { value: 'monthly', label: t('communities.everyMonthOnThe', { nth, weekday }) },
  ]
}

/** How a card says an event repeats ("Every week on Tuesday · until 31 Mar 2027"), or undefined. */
export function repeatText(
  event: Pick<
    CommunityEvent,
    'repeat' | 'time_zone' | 'repeat_until' | 'series_start' | 'starts_at'
  >,
) {
  if (!event.repeat) return undefined
  const first = new Date(event.series_start ?? event.starts_at)
  const label = repeatChoices(first, event.time_zone ?? undefined).find(
    (c) => c.value === event.repeat,
  )?.label
  if (!label) return undefined
  if (!event.repeat_until) return label
  const [y, m, d] = event.repeat_until.split('-').map(Number)
  return t('communities.until2', { label, value: formatDate(new Date(y, m - 1, d)) })
}
