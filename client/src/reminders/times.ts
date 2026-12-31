// SPDX-License-Identifier: AGPL-3.0-only
import { whenAhead } from '../communities/when'
import { serverDate } from '../data/clock'
import { formatTime, formatWeekday } from '../ui/dates'
/**
 * The ready times of "Remind me" (ADR 0120): in 20 minutes, in an hour, in
 * three hours, tomorrow at 9, next Monday at 9. Local time, to the minute.
 * On a Sunday next Monday is tomorrow: said once (ADR 0157).
 */
export type ReminderChoice = {
  key: 'minutes20' | 'hour1' | 'hours3' | 'tomorrow' | 'nextWeek'
  at: Date
}

const MINUTE = 60_000

export function reminderChoices(now = serverDate()): ReminderChoice[] {
  const ahead = (minutes: number) => {
    const d = new Date(now.getTime() + minutes * MINUTE)
    d.setSeconds(0, 0)
    return d
  }
  const nine = (days: number) => {
    const d = new Date(now)
    d.setDate(d.getDate() + days)
    d.setHours(9, 0, 0, 0)
    return d
  }
  // Next Monday: a week ahead when today is Monday.
  const toMonday = (8 - now.getDay()) % 7 || 7
  const choices: ReminderChoice[] = [
    { key: 'minutes20', at: ahead(20) },
    { key: 'hour1', at: ahead(60) },
    { key: 'hours3', at: ahead(180) },
    { key: 'tomorrow', at: nine(1) },
  ]
  if (toMonday > 1) choices.push({ key: 'nextWeek', at: nine(toMonday) })
  return choices
}

/**
 * When a ready time is, beside its name: only what the name leaves out
 * (ADR 0197). "In 1 hour" 14:20, "Tomorrow" 09:00, "Next week" Mon 09:00; past
 * midnight "In 3 hours" is tomorrow 01:20.
 */
export function choiceTime({ key, at }: ReminderChoice, now = serverDate()) {
  if (key === 'nextWeek') return `${formatWeekday(at)} ${formatTime(at)}`
  if (key === 'tomorrow' || at.toDateString() === now.toDateString()) return formatTime(at)
  return whenAhead(at.toISOString())
}
