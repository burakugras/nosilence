// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Dates and times as the app writes them: English like the rest of the
 * screens, the 24-hour clock, the same shape everywhere ("8 Dec 2026, 16:55"),
 * in the device's time zone.
 */
const LOCALE = 'en-GB'

const time = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' })
const day = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' })
const date = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' })

const asDate = (d: Date | string) => (typeof d === 'string' ? new Date(d) : d)

/** "16:55" */
export const formatTime = (d: Date | string) => time.format(asDate(d))

/** "8 Dec" */
export const formatDay = (d: Date | string) => day.format(asDate(d))

/** "8 Dec 2026" */
export const formatDate = (d: Date | string) => date.format(asDate(d))

/** "8 Dec 2026, 16:55" */
export const formatDateTime = (d: Date | string) => `${formatDate(d)}, ${formatTime(d)}`
