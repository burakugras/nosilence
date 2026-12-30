// SPDX-License-Identifier: AGPL-3.0-only
import { serverNow } from '../data/clock'
import { t } from '../i18n'
import { formatDate } from '../ui/dates'

/** "Active now", "Active 5 minutes ago", "Active 3 hours ago", "Active 2 Dec 2026". */
export function seenText(at: string | null, now = serverNow()) {
  if (!at) return null
  const minutes = Math.floor((now - new Date(at).getTime()) / 60_000)
  if (minutes < 10) return t('accounts.activeNow')
  if (minutes < 60) return t('accounts.activeMinutesAgo', { count: minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('accounts.activeHoursAgo', { count: hours })
  return t('accounts.active', { value: formatDate(at) })
}
