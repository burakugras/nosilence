// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Message, Poll, PollVotes } from '../api/messages'
import { PollView } from './PollView'

const show = (poll: Partial<Poll>, votes: PollVotes) => {
  const message = {
    id: 'm1',
    seq: 1,
    text: 'Start time?',
    inserted_at: new Date().toISOString(),
    attachments: [],
    poll: { options: 2, multiple: false, ends_at: null, ended_at: null, ...poll },
    poll_votes: votes,
  } as unknown as Message & { poll: Poll }
  return render(
    <PollView
      message={message}
      question="Start time?"
      canEnd={false}
      canVote
      onVote={() => undefined}
      onEnd={() => undefined}
      loadVoters={async () => ({ users: [], more: 0 }) as never}
    />,
  )
}

const ended = new Date(Date.now() - 60_000).toISOString()

describe('a poll (ADR 0114)', () => {
  it('ended: the winner is checked and named; no marks to pick with', () => {
    const { container } = show(
      { choices: ['18:00', '19:00'], ended_at: ended },
      { counts: [0, 1], voters: 1, mine: [1] },
    )
    expect(screen.getByText('19:00 won')).toBeInTheDocument()
    expect(container.querySelectorAll('.poll-mark')).toHaveLength(0)
    expect(container.querySelectorAll('.poll-won .icon')).toHaveLength(1)
    expect(
      screen.getByRole('radio', { name: /^19:00/ }).querySelector('.poll-won .icon'),
    ).not.toBeNull()
  })

  it('ended in a tie says so; with no votes, no winner', () => {
    const { unmount } = show(
      { choices: ['A', 'B'], ended_at: ended },
      { counts: [1, 1], voters: 2, mine: [] },
    )
    expect(screen.getByText('Tie')).toBeInTheDocument()
    unmount()
    show({ choices: ['A', 'B'], ended_at: ended }, { counts: [0, 0], voters: 0, mine: [] })
    expect(screen.queryByText('Tie')).toBeNull()
    expect(screen.queryByText(/ won$/)).toBeNull()
  })

  it('several answers: counts people, and says what the shares are of', () => {
    show(
      { choices: ['Chips', 'Fruit', 'Pizza'], options: 3, multiple: true },
      { counts: [1, 0, 1], voters: 1, mine: [0, 2] },
    )
    expect(screen.getByText('1 person voted')).toBeInTheDocument()
    expect(screen.getByText(/Shares are of the people who voted/)).toBeInTheDocument()
    expect(screen.queryByText(/won$/)).toBeNull()
  })

  it('one answer, still open: votes, as before', () => {
    const { container } = show({ choices: ['A', 'B'] }, { counts: [2, 1], voters: 3, mine: [] })
    expect(screen.getByText('3 votes')).toBeInTheDocument()
    expect(container.querySelectorAll('.poll-mark')).toHaveLength(2)
  })

  it('no votes yet: no "0% · 0" on the options (ADR 0145)', () => {
    const { container, unmount } = show(
      { choices: ['Chess', 'Go'] },
      { counts: [0, 0], voters: 0, mine: [] },
    )
    expect(container.querySelectorAll('.poll-count')).toHaveLength(0)
    expect(screen.getByRole('radio', { name: 'Chess' })).toBeInTheDocument()
    unmount()
    const again = show({ choices: ['Chess', 'Go'] }, { counts: [1, 0], voters: 1, mine: [] })
    expect(again.container.querySelectorAll('.poll-count')).toHaveLength(2)
  })
})
