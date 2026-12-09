// SPDX-License-Identifier: AGPL-3.0-only
/** Slow mode (ADR 0053): the seconds a member waits between messages in a channel. */

/** The choices, as the server allows them; 0 is off. */
export const PACES = [0, 5, 10, 30, 60, 300, 900, 3600] as const

/** "5 seconds", "1 minute", "1 hour". */
export function paceLabel(seconds: number) {
  if (seconds >= 3600 && seconds % 3600 === 0) return plural(seconds / 3600, 'hour')
  if (seconds >= 60 && seconds % 60 === 0) return plural(seconds / 60, 'minute')
  return plural(seconds, 'second')
}

const plural = (n: number, unit: string) => (n === 1 ? `1 ${unit}` : `${n} ${unit}s`)
