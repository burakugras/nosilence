// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Group posts (ADR 0118, "looking for a group"): what the screens compute
 * from a post and the people in it. The server keeps the size, the start
 * and who joined; the game and the note are sealed.
 */
import { serverNow } from '../data/clock'
import type { Poll, PollVotes } from '../api/messages'
import { t } from '../i18n'
import { formatDay, formatTime } from '../ui/dates'
import { pollEnded } from './polls'

export const MIN_SIZE = 2
export const MAX_SIZE = 10
export const DEFAULT_SIZE = 4
export const MAX_GAME = 100
export const MAX_NOTE = 200
/** How far ahead a post may start, as the server allows. */
export const AHEAD_DAYS = 7

export type GroupState = {
  /** The people in it, its author first. */
  people: string[]
  size: number
  full: boolean
  ended: boolean
  /** Its start is still ahead. */
  later: boolean
}

export function groupState(
  poll: Poll,
  votes: PollVotes | null | undefined,
  author: string | undefined,
  now = serverNow(),
): GroupState {
  const size = poll.size ?? MIN_SIZE
  const people = [...(author ? [author] : []), ...(votes?.joined ?? [])]
  return {
    people,
    size,
    full: people.length >= size,
    ended: pollEnded(poll, now),
    later: !!poll.starts_at && Date.parse(poll.starts_at) > now,
  }
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

/** "Starts today at 21:00", "Started · closes in 1 h 20 min", "Closed". */
export function groupWhen(poll: Poll, now = serverNow()): string {
  if (pollEnded(poll, now)) return t('groups.closed')
  if (poll.starts_at && Date.parse(poll.starts_at) > now) {
    const start = new Date(poll.starts_at)
    const today = new Date(now)
    // Not 24 hours on: the day the clocks change has 23 or 25.
    const tomorrow = new Date(now)
    tomorrow.setDate(tomorrow.getDate() + 1)
    const time = formatTime(start)
    if (sameDay(start, today)) return t('groups.startsToday', { time })
    if (sameDay(start, tomorrow)) return t('groups.startsTomorrow', { time })
    return t('groups.startsOn', { day: formatDay(start), time })
  }
  const minutes = poll.ends_at
    ? Math.max(1, Math.ceil((Date.parse(poll.ends_at) - now) / 60_000))
    : 0
  const left =
    minutes >= 60
      ? t('groups.hoursMinutes', { h: Math.floor(minutes / 60), m: minutes % 60 })
      : t('groups.minutes', { count: minutes })
  return t('groups.onNow', { left })
}

/** What a draft lacks before it can be sent, if anything. */
export function groupProblem(game: string, startsAt: string | null, now = serverNow()) {
  if (!game.trim()) return t('groups.writeTheGame')
  if (startsAt !== null) {
    const at = Date.parse(startsAt)
    if (Number.isNaN(at)) return t('groups.pickATime')
    if (at < now - 60_000) return t('groups.timeHasPassed')
    if (at > now + AHEAD_DAYS * 86_400_000) return t('groups.atMostAWeek')
  }
  return undefined
}

/** A `datetime-local` value (local time, to the minute) for a moment. */
export function localInput(at: number) {
  const d = new Date(at)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
