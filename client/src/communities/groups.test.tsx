// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Message, Poll, PollVotes } from '../api/messages'
import { GroupView } from './GroupView'
import { groupProblem, groupState, groupWhen, localInput } from './groups'
import { withMyChoice } from './polls'

const NOW = Date.parse('2026-12-23T18:00:00Z')
const iso = (ms: number) => new Date(ms).toISOString()

const lfg = (poll: Partial<Poll> = {}): Poll =>
  ({
    kind: 'lfg',
    options: 1,
    multiple: false,
    size: 4,
    starts_at: iso(NOW - 600_000),
    ends_at: iso(NOW + 6_600_000),
    ended_at: null,
    ...poll,
  }) as Poll

const votes = (joined: string[]): PollVotes =>
  ({ counts: [joined.length], voters: joined.length, mine: [], joined }) as PollVotes

describe('group posts (ADR 0118)', () => {
  it('counts the author in, and is full at its size', () => {
    expect(groupState(lfg(), votes(['b']), 'a', NOW)).toMatchObject({
      people: ['a', 'b'],
      size: 4,
      full: false,
      ended: false,
      later: false,
    })
    expect(groupState(lfg({ size: 2 }), votes(['b']), 'a', NOW).full).toBe(true)
    expect(groupState(lfg({ starts_at: iso(NOW + 3_600_000) }), null, 'a', NOW).later).toBe(true)
  })

  it('says when: ahead, on now with the time left, and closed', () => {
    const later = groupWhen(lfg({ starts_at: iso(NOW + 3_600_000) }), NOW)
    expect(later).toMatch(/today|tomorrow/)
    expect(groupWhen(lfg(), NOW)).toBe('On now · closes in 1 h 50 min')
    // Whole hours without "0 min" (ADR 0209).
    expect(groupWhen(lfg({ ends_at: iso(NOW + 120 * 60_000) }), NOW)).toBe('On now · closes in 2 h')
    expect(groupWhen(lfg({ ends_at: iso(NOW + 5 * 60_000) }), NOW)).toBe('On now · closes in 5 min')
    expect(groupWhen(lfg({ ended_at: iso(NOW - 1000) }), NOW)).toBe('Closed')
  })

  it('refuses a draft without a game, or with a time past or too far', () => {
    expect(groupProblem('  ', null, NOW)).toBe('Write the game.')
    expect(groupProblem('Chess', 'soon', NOW)).toBe('Pick a time.')
    expect(groupProblem('Chess', iso(NOW - 3_600_000), NOW)).toBe('That time has passed.')
    expect(groupProblem('Chess', iso(NOW + 8 * 86_400_000), NOW)).toMatch(/a week/)
    expect(groupProblem('Chess', iso(NOW + 3_600_000), NOW)).toBeUndefined()
    expect(groupProblem('Chess', null, NOW)).toBeUndefined()
  })

  it('writes a local time for the picker, to the minute', () => {
    expect(localInput(new Date(2026, 0, 2, 3, 4, 59).getTime())).toBe('2026-01-02T03:04')
  })

  it('keeps who joined in order as the user joins and leaves', () => {
    const before = votes(['b'])
    const joined = withMyChoice(before, [0], 'me')
    expect(joined.joined).toEqual(['b', 'me'])
    expect(withMyChoice(joined, [], 'me').joined).toEqual(['b'])
  })
})

describe('GroupView', () => {
  const show = (poll: Partial<Poll>, joined: string[], { me = 'me', canEnd = false } = {}) => {
    const onJoin = vi.fn()
    const message = {
      id: 'm1',
      seq: 1,
      text: 'Deep Rock',
      inserted_at: iso(Date.now()),
      attachments: [],
      author: { id: 'host', display_name: 'Host', avatar: null },
      // The card reads the clock itself: times around the real now.
      poll: {
        ...lfg({ starts_at: iso(Date.now() - 600_000), ends_at: iso(Date.now() + 6_600_000) }),
        choices: ['Bring a mic'],
        ...poll,
      },
      poll_votes: votes(joined),
    } as unknown as Message & { poll: Poll }
    render(
      <GroupView
        message={message}
        me={me}
        personOf={(id) => ({ id, display_name: `Name ${id}` })}
        canJoin
        canEnd={canEnd}
        onJoin={onJoin}
        onEnd={() => undefined}
      />,
    )
    return onJoin
  }

  it('shows the game, the note, the count and a place for each', () => {
    show({}, ['b'])
    expect(screen.getByRole('heading', { name: 'Deep Rock' })).toBeInTheDocument()
    expect(screen.getByText('Bring a mic')).toBeInTheDocument()
    expect(screen.getByText('2/4')).toBeInTheDocument()
    const seats = screen.getByRole('list', { name: 'People in the group' })
    expect(seats).toHaveTextContent('Host, who posted it')
    expect(seats).toHaveTextContent('Name b')
    expect(seats).toHaveTextContent('2 open places')
  })

  it('joins, leaves, and cannot join when full', () => {
    const onJoin = show({}, ['b'])
    fireEvent.click(screen.getByRole('button', { name: 'Join' }))
    expect(onJoin).toHaveBeenCalledWith(true)
  })

  it('offers leaving to someone in it', () => {
    const onJoin = show({}, ['me'])
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
    expect(onJoin).toHaveBeenCalledWith(false)
  })

  it('is full at its size', () => {
    show({ size: 2 }, ['b'])
    expect(screen.getByRole('button', { name: 'Full' })).toBeDisabled()
  })

  it('gives the author no join, only closing', () => {
    show({}, [], { me: 'host', canEnd: true })
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Close the group' })).toBeInTheDocument()
  })

  it('offers nothing once closed', () => {
    show({ ended_at: iso(Date.now() - 1000) }, [])
    expect(screen.queryByRole('button')).toBeNull()
  })
})
