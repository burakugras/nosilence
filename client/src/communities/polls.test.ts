// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import type { Message, Poll } from '../api/messages'
import {
  applyPollEvent,
  draftFault,
  draftProblem,
  pollEnded,
  share,
  timeLeft,
  toggleChoice,
  withMyChoice,
} from './polls'

const NOW = Date.parse('2026-12-03T12:00:00Z')
const poll = (over: Partial<Poll> = {}): Poll => ({
  options: 3,
  multiple: false,
  ends_at: null,
  ended_at: null,
  choices: ['a', 'b', 'c'],
  ...over,
})

describe('polls', () => {
  it('one answer moves; several toggle', () => {
    expect(toggleChoice(poll(), [], 1)).toEqual([1])
    expect(toggleChoice(poll(), [1], 2)).toEqual([2])
    expect(toggleChoice(poll(), [1], 1)).toEqual([])
    const multi = poll({ multiple: true })
    expect(toggleChoice(multi, [2], 0)).toEqual([0, 2])
    expect(toggleChoice(multi, [0, 2], 2)).toEqual([0])
  })

  it('counts the user’s own choice at once', () => {
    const votes = { counts: [2, 1, 0], voters: 3, mine: [0] }
    expect(withMyChoice(votes, [2])).toEqual({ counts: [1, 1, 1], voters: 3, mine: [2] })
    expect(withMyChoice(votes, [])).toEqual({ counts: [1, 1, 0], voters: 2, mine: [] })
    expect(withMyChoice({ counts: [0, 0, 0], voters: 0, mine: [] }, [1, 2])).toEqual({
      counts: [0, 1, 1],
      voters: 1,
      mine: [1, 2],
    })
  })

  it('applies live changes, keeping the user’s choices from others’ votes', () => {
    const m = {
      id: 'm',
      poll: poll(),
      poll_votes: { counts: [1, 0, 0], voters: 1, mine: [0] },
    } as Message
    const other = applyPollEvent(
      m,
      { message_id: 'm', counts: [1, 1, 0], voters: 2, user_id: 'x', choices: [1] },
      'me',
    )
    expect(other.poll_votes).toEqual({ counts: [1, 1, 0], voters: 2, mine: [0] })
    const mine = applyPollEvent(
      m,
      { message_id: 'm', counts: [0, 1, 0], voters: 1, user_id: 'me', choices: [1] },
      'me',
    )
    expect(mine.poll_votes?.mine).toEqual([1])
    const ended = applyPollEvent(m, { message_id: 'm', ended_at: '2026-12-03T12:00:00Z' }, 'me')
    expect(ended.poll?.ended_at).toBe('2026-12-03T12:00:00Z')
    expect(ended.poll_votes).toBe(m.poll_votes)
    expect(applyPollEvent(m, { message_id: 'other', voters: 9, counts: [] }, 'me')).toBe(m)
  })

  it('tells the time left and when it ended', () => {
    const at = (ms: number) => new Date(NOW + ms).toISOString()
    expect(timeLeft(poll({ ends_at: at(3 * 3600_000) }), NOW)).toBe('Ends in 3 hours')
    expect(timeLeft(poll({ ends_at: at(90_000) }), NOW)).toBe('Ends in 2 minutes')
    expect(timeLeft(poll({ ends_at: at(3 * 86_400_000) }), NOW)).toBe('Ends in 3 days')
    // The nearest whole hour or day: a day-long poll just made is "1 day".
    expect(timeLeft(poll({ ends_at: at(86_400_000 - 60_000) }), NOW)).toBe('Ends in 1 day')
    expect(timeLeft(poll({ ends_at: at(2.6 * 3600_000) }), NOW)).toBe('Ends in 3 hours')
    expect(timeLeft(poll({ ends_at: at(59.5 * 60_000) }), NOW)).toBe('Ends in 1 hour')
    expect(timeLeft(poll(), NOW)).toBe('No end set')
    expect(pollEnded(poll({ ends_at: at(-1) }), NOW)).toBe(true)
    expect(timeLeft(poll({ ended_at: at(-5) }), NOW)).toBe('Ended')
  })

  it('shares are of the voters', () => {
    expect(share(1, 3)).toBe(33)
    expect(share(0, 0)).toBe(0)
  })

  it('checks a draft', () => {
    expect(draftProblem('', ['a', 'b'])).toMatch(/question/)
    expect(draftProblem('Q?', ['a', ' '])).toMatch(/at least 2/)
    expect(draftProblem('Q?', ['a', 'A'])).toMatch(/same/)
    expect(draftProblem('Q?', ['a', 'x'.repeat(81)])).toMatch(/80/)
    expect(draftProblem('Q?', ['a', 'b', ''])).toBeUndefined()
  })
})

describe('draftFault', () => {
  it('points at the field draftProblem is about', () => {
    expect(draftFault(' ', ['a', 'b'])).toBe('question')
    expect(draftFault('Which?', ['', ''])).toBe(0)
    expect(draftFault('Which?', ['a', ''])).toBe(1)
    expect(draftFault('Which?', ['a', 'b', ' A '])).toBe(2)
    expect(draftFault('Which?', ['a', 'x'.repeat(500)])).toBe(1)
  })
})
