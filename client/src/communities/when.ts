// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
import { formatDateTime, formatTime } from '../ui/dates'

/** "Today 20:14", "Yesterday 20:14", or the date and time ("8 Dec 2026, 20:14"). */
export function when(iso: string) {
  const time = formatTime(iso)
  const days = Math.round(
    (new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000,
  )
  if (days === 0) return t('communities.today2', { time })
  if (days === 1) return t('communities.yesterday', { time })
  return formatDateTime(iso)
}
