// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'

/** How long a call lasted, in words: under a minute, minutes, or hours and minutes. */
export function callDuration(seconds: number) {
  if (seconds < 60) return t('voice.underAMinute')
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return t('voice.minutes', { count: minutes })
  return t('voice.hoursMinutes', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })
}
