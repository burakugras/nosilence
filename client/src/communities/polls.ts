// SPDX-License-Identifier: AGPL-3.0-only
import { serverNow } from '../data/clock'
import { t } from '../i18n'
/**
 * Polls (ADR 0039): what the screens compute from a poll and its votes. The
 * server counts the votes; the words of the options are inside the sealed
 * message.
 */
import type { Message, Poll, PollVotes } from '../api/messages'

/** The ways a poll can run, as the server allows them (null: until ended). */
export const POLL_DURATIONS: { seconds: number | null; label: string }[] = [
  [3600, '1h'],
  [14_400, '4h'],
  [86_400, '1d'],
  [259_200, '3d'],
  [604_800, '1w'],
  [null, 'open'],
].map(([seconds, id]) => ({
  seconds: seconds as number | null,
  // A getter: the words follow the language at the time they are shown.
  get label() {
    return t(`communities.pollFor_${id as '1h' | '4h' | '1d' | '3d' | '1w' | 'open'}`)
  },
}))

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
  /** A group post's people, after someone joined or left (ADR 0118). */
  joined?: string[]
}

/** A poll no one voted on yet (a new one, or one that came in a live event). */
export const noVotes = (poll: Poll): PollVotes => ({
  counts: Array.from({ length: poll.options }, () => 0),
  voters: 0,
  mine: [],
  ...(poll.kind === 'lfg' ? { joined: [] } : {}),
})

/** True once the poll takes no more votes. */
export const pollEnded = (poll: Poll, now = serverNow()) =>
  !!poll.ended_at || (!!poll.ends_at && Date.parse(poll.ends_at) <= now)

/** The user's choices after clicking option `i`: one moves, several toggle. */
export function toggleChoice(poll: Poll, mine: number[], i: number): number[] {
  if (!poll.multiple) return mine.includes(i) ? [] : [i]
  return mine.includes(i) ? mine.filter((x) => x !== i) : [...mine, i].sort((a, b) => a - b)
}

/** The votes as they are after the user's own choice, before the server answers. */
export function withMyChoice(votes: PollVotes, choices: number[], me?: string): PollVotes {
  const counts = votes.counts.map(
    (c, i) => c - Number(votes.mine.includes(i)) + Number(choices.includes(i)),
  )
  const before = Number(votes.mine.length > 0)
  const after = Number(choices.length > 0)
  const result = { counts, voters: votes.voters - before + after, mine: choices }
  // A group post: the user joins at the end, or leaves (ADR 0118).
  if (!votes.joined || !me) return result
  const others = votes.joined.filter((id) => id !== me)
  return { ...result, joined: choices.length > 0 ? [...others, me] : others }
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
          ...(e.joined ? { joined: e.joined } : {}),
        }
      : m.poll_votes
  return { ...m, poll, poll_votes: votes }
}

/** A whole-number share of the voters (people, not votes: several choices add up past 100). */
export const share = (count: number, voters: number) =>
  voters > 0 ? Math.round((count / voters) * 100) : 0

/**
 * "Ends in 3 hours", "Ends in 12 minutes", "Ended". Hours and days are the
 * nearest whole one (ADR 0104): a day-long poll just made says "1 day", not
 * "23 hours".
 */
export function timeLeft(poll: Poll, now = serverNow()) {
  if (pollEnded(poll, now)) return t('communities.ended')
  if (!poll.ends_at) return t('communities.noEndSet')
  const minutes = Math.max(1, Math.ceil((Date.parse(poll.ends_at) - now) / 60_000))
  if (minutes < 60) return t('communities.endsInMinutes', { count: minutes })
  const hours = Math.round(minutes / 60)
  if (hours < 24) return t('communities.endsInHours', { count: hours })
  return t('communities.endsInDays', { count: Math.round(minutes / 1440) })
}

/** What a draft lacks before it can be sent, if anything. */
/** Which field `draftProblem` is about: the question, or an option by its place. */
export function draftFault(question: string, options: string[]): 'question' | number {
  if (!question.trim() || question.length > MAX_QUESTION) return 'question'
  const all = options.map((o) => o.trim().toLowerCase())
  const empty = all.indexOf('')
  if (all.filter(Boolean).length < MIN_OPTIONS && empty >= 0) return empty
  const long = all.findIndex((o) => o.length > MAX_OPTION)
  if (long >= 0) return long
  return all.findIndex((o, i) => o && all.indexOf(o) < i)
}

export function draftProblem(question: string, options: string[]) {
  if (!question.trim()) return t('communities.writeAQuestion')
  if (question.length > MAX_QUESTION)
    return t('communities.theQuestionCanBeAt', { MAXQUESTION: MAX_QUESTION })
  const filled = options.map((o) => o.trim()).filter(Boolean)
  if (filled.length < MIN_OPTIONS)
    return t('communities.giveAtLeastOptions', { MINOPTIONS: MIN_OPTIONS })
  if (filled.some((o) => o.length > MAX_OPTION))
    return t('communities.anOptionCanBeAt', { MAXOPTION: MAX_OPTION })
  if (new Set(filled.map((o) => o.toLowerCase())).size < filled.length)
    return t('communities.twoOptionsAreTheSame')
  return undefined
}
