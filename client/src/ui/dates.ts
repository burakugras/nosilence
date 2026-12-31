// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Dates and times as the app writes them: in the user's language (ADR 0084),
 * the 24-hour clock, the same shape everywhere ("8 Dec 2026, 16:55"), in the
 * device's time zone.
 */
import { currentLanguage } from '../i18n'
import { DATE_LOCALES } from '../i18n/languages'

type Formats = Record<'time' | 'day' | 'date' | 'month' | 'weekday', Intl.DateTimeFormat>
const made = new Map<string, Formats>()

/** The formats for the language in use, made once per language. */
function formats(): Formats {
  const locale = DATE_LOCALES[currentLanguage()]
  let f = made.get(locale)
  if (!f) {
    f = {
      time: new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }),
      day: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }),
      date: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
      weekday: new Intl.DateTimeFormat(locale, { weekday: 'short' }),
      month: new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }),
    }
    made.set(locale, f)
  }
  return f
}

const asDate = (d: Date | string) => (typeof d === 'string' ? new Date(d) : d)

/** "16:55" */
export const formatTime = (d: Date | string) => formats().time.format(asDate(d))

/** "Mon" */
export const formatWeekday = (d: Date | string) => formats().weekday.format(asDate(d))

/** "8 Dec" */
export const formatDay = (d: Date | string) => formats().day.format(asDate(d))

/**
 * "8 Dec 2026". Russian adds "г." (year) with its own full stop, which made
 * two at the end of a sentence: the year alone says it (ADR 0157).
 */
export const formatDate = (d: Date | string) =>
  formats()
    .date.format(asDate(d))
    .replace(/\s*г\.$/, '')

/** "December 2026" */
export const formatMonth = (d: Date | string) =>
  formats()
    .month.format(asDate(d))
    .replace(/\s*г\.$/, '')

/** "8 Dec 2026, 16:55" */
export const formatDateTime = (d: Date | string) => `${formatDate(d)}, ${formatTime(d)}`
