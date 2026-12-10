// SPDX-License-Identifier: AGPL-3.0-only
import { formatDate } from '../ui/dates'

/** "Active now", "Active 5 minutes ago", "Active 3 hours ago", "Active 2 Dec 2026". */
export function seenText(at: string | null, now = Date.now()) {
  if (!at) return null
  const minutes = Math.floor((now - new Date(at).getTime()) / 60_000)
  if (minutes < 10) return 'Active now'
  if (minutes < 60) return `Active ${minutes} minutes ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return hours === 1 ? 'Active 1 hour ago' : `Active ${hours} hours ago`
  return `Active ${formatDate(at)}`
}
