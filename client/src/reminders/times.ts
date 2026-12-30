// SPDX-License-Identifier: AGPL-3.0-only
import { serverDate } from '../data/clock'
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
