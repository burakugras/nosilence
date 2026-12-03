// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Polls (ADR 0039): what the screens compute from a poll and its votes. The
 * server counts the votes; the words of the options are inside the sealed
 * message.
 */
import type { Message, Poll, PollVotes } from '../api/messages'

/** The ways a poll can run, as the server allows them (null: until ended). */
export const POLL_DURATIONS: { seconds: number | null; label: string }[] = [
  { seconds: 3600, label: '1 hour' },
  { seconds: 14_400, label: '4 hours' },
  { seconds: 86_400, label: '1 day' },
  { seconds: 259_200, label: '3 days' },
  { seconds: 604_800, label: '1 week' },
  { seconds: null, label: 'Until ended' },
]

export const MIN_OPTIONS = 2
export const MAX_OPTIONS = 10
export const MAX_QUESTION = 300
export const MAX_OPTION = 80

/** A live change to a poll: new counts after someone voted, or its early end. */
export type PollEvent = {
  message_id: string
  counts?: number[]
  voters?: number
  user_id?: string
  choices?: number[]
  ended_at?: string | null
}

/** A poll no one voted on yet (a new one, or one that came in a live event). */
export const noVotes = (poll: Poll): PollVotes => ({
  counts: Array.from({ length: poll.options }, () => 0),
  voters: 0,
  mine: [],
})

/** True once the poll takes no more votes. */
export const pollEnded = (poll: Poll, now = Date.now()) =>
  !!poll.ended_at || (!!poll.ends_at && Date.parse(poll.ends_at) <= now)

/** The user's choices after clicking option `i`: one moves, several toggle. */
export function toggleChoice(poll: Poll, mine: number[], i: number): number[] {
  if (!poll.multiple) return mine.includes(i) ? [] : [i]
  return mine.includes(i) ? mine.filter((x) => x !== i) : [...mine, i].sort((a, b) => a - b)
}

/** The votes as they are after the user's own choice, before the server answers. */
export function withMyChoice(votes: PollVotes, choices: number[]): PollVotes {
  const counts = votes.counts.map(
    (c, i) => c - Number(votes.mine.includes(i)) + Number(choices.includes(i)),
  )
  const before = Number(votes.mine.length > 0)
  const after = Number(choices.length > 0)
  return { counts, voters: votes.voters - before + after, mine: choices }
}

/** A message after a live poll event; `me` keeps the user's own choices right. */
export function applyPollEvent(m: Message, e: PollEvent, me: string): Message {
  if (m.id !== e.message_id || !m.poll) return m
  const poll = e.ended_at ? { ...m.poll, ended_at: e.ended_at } : m.poll
  const votes =
    e.counts && e.voters !== undefined
      ? {
          counts: e.counts,
          voters: e.voters,
          mine: e.user_id === me ? (e.choices ?? []) : (m.poll_votes?.mine ?? []),
        }
      : m.poll_votes
  return { ...m, poll, poll_votes: votes }
}

/** A whole-number share of the voters (people, not votes: several choices add up past 100). */
export const share = (count: number, voters: number) =>
  voters > 0 ? Math.round((count / voters) * 100) : 0

/** "Ends in 3 hours", "Ends in 12 minutes", "Ended". */
export function timeLeft(poll: Poll, now = Date.now()) {
  if (pollEnded(poll, now)) return 'Ended'
  if (!poll.ends_at) return 'No end set'
  const minutes = Math.max(1, Math.ceil((Date.parse(poll.ends_at) - now) / 60_000))
  const [n, unit] =
    minutes < 60
      ? [minutes, 'minute']
      : minutes < 24 * 60
        ? [Math.floor(minutes / 60), 'hour']
        : [Math.round(minutes / 1440), 'day']
  return `Ends in ${n} ${unit}${n === 1 ? '' : 's'}`
}

/** What a draft lacks before it can be sent, if anything. */
export function draftProblem(question: string, options: string[]) {
  if (!question.trim()) return 'Write a question.'
  if (question.length > MAX_QUESTION)
    return `The question can be at most ${MAX_QUESTION} characters.`
  const filled = options.map((o) => o.trim()).filter(Boolean)
  if (filled.length < MIN_OPTIONS) return `Give at least ${MIN_OPTIONS} options.`
  if (filled.some((o) => o.length > MAX_OPTION))
    return `An option can be at most ${MAX_OPTION} characters.`
  if (new Set(filled.map((o) => o.toLowerCase())).size < filled.length)
    return 'Two options are the same.'
  return undefined
}
