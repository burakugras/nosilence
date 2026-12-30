// SPDX-License-Identifier: AGPL-3.0-only
import { serverDate } from '../data/clock'
import { t } from '../i18n'
import { formatDate, formatDateTime, formatDay, formatTime } from '../ui/dates'

/** "Today 20:14", "Yesterday 20:14", or the date and time ("8 Dec 2026, 20:14"). */
export function when(iso: string) {
  const time = formatTime(iso)
  const days = Math.round(
    (serverDate().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000,
  )
  if (days === 0) return t('communities.today2', { time })
  if (days === 1) return t('communities.yesterday', { time })
  return formatDateTime(iso)
}

/**
 * A time ahead, in a sentence (ADR 0105): "today 20:14", "tomorrow 09:00", or
 * the date and time ("8 Jan 2027, 20:14"). For the end of a timeout.
 */
export function whenAhead(iso: string) {
  const time = formatTime(iso)
  const days = Math.round(
    (new Date(iso).setHours(0, 0, 0, 0) - serverDate().setHours(0, 0, 0, 0)) / 86_400_000,
  )
  if (days === 0) return t('communities.todayAt', { time })
  if (days === 1) return t('communities.tomorrowAt', { time })
  return formatDateTime(iso)
}

/** The calendar day a message was sent on, in the device's time zone. */
export const dayOf = (iso: string) => new Date(iso).toDateString()

/**
 * The label of the line between two days in a conversation (ADR 0093):
 * "Today · 14 Dec", "Yesterday · 13 Dec", or the date ("8 Dec 2026").
 */
export function dayLabel(iso: string) {
  const days = Math.round(
    (serverDate().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000,
  )
  if (days === 0) return `${t('communities.today')} · ${formatDay(iso)}`
  if (days === 1) return `${t('communities.yesterdayDay')} · ${formatDay(iso)}`
  return formatDate(iso)
}
