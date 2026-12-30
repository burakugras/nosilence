// SPDX-License-Identifier: AGPL-3.0-only
import { serverNow } from '../data/clock'
import { t as translate } from '../i18n'

/** Whole minutes since `since`, at least 0. */
export const minutesSince = (since: string, now = serverNow()) =>
  Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000))

/** How long, in words: "5 min", "2 h 5 min". */
export function playedFor(minutes: number) {
  if (minutes < 60) return translate('games.minutes', { count: minutes })
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m === 0
    ? translate('games.hours', { count: h })
    : translate('games.hoursMinutes', { h, m })
}
