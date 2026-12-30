// SPDX-License-Identifier: AGPL-3.0-only
import { serverDate } from '../data/clock'
import { useTranslation } from 'react-i18next'
import { whenAhead } from '../communities/when'
import { formatDay, formatTime } from '../ui/dates'
import { Icon } from '../ui/Icon'

/** The time alone today; another day says which ("24 Dec 09:00"). */
function shortWhen(at: string) {
  const time = formatTime(at)
  return new Date(at).toDateString() === serverDate().toDateString()
    ? time
    : `${formatDay(at)} ${time}`
}

/**
 * A message the user is to be reminded of (ADR 0120), marked by its time:
 * a clock and when, or only the clock beside a grouped message.
 */
export function ReminderMark({ at, compact = false }: { at: string; compact?: boolean }) {
  const { t } = useTranslation()
  const said = t('reminders.reminderAt', { when: whenAhead(at) })
  return (
    <span
      className={compact ? 'reminder-mark compact' : 'reminder-mark'}
      role="img"
      aria-label={said}
      title={said}
    >
      <Icon name="clock" />
      {!compact && <span aria-hidden="true">{shortWhen(at)}</span>}
    </span>
  )
}
