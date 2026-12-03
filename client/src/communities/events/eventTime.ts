// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An event's times (ADR 0045): the form's date and clock fields in the
 * device's time zone, and how a card says when it is.
 */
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
export function nextHour(now = new Date()) {
  const d = new Date(now)
  d.setHours(d.getHours() + 1, 0, 0, 0)
  return d
}

const dayName = new Intl.DateTimeFormat('en-GB', { weekday: 'short' })

function dayWord(d: Date, now: Date) {
  const days = Math.round(
    (new Date(d).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000,
  )
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days > 1 && days < 7) return dayName.format(d)
  return formatDate(d)
}

/** "Today 21:00–23:00", "Tomorrow 21:00", "Sat 21:00", "8 Jan 2027 21:00". */
export function whenText(startsAt: string, endsAt: string | null, now = new Date()) {
  const start = new Date(startsAt)
  const text = `${dayWord(start, now)} ${formatTime(start)}`
  if (!endsAt) return text
  const end = new Date(endsAt)
  const sameDay = dateField(start) === dateField(end)
  return sameDay
    ? `${text}–${formatTime(end)}`
    : `${text} – ${dayWord(end, now)} ${formatTime(end)}`
}
