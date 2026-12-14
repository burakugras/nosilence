// SPDX-License-Identifier: AGPL-3.0-only
import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { refreshConversations } from '../social/conversationsStore'

// A new account: no community, no friend, no conversation (ADR 0101).
vi.mock('../api/places', () => ({
  listPlaces: () => Promise.resolve({ communities: [], channels: [] }),
}))
vi.mock('../api/events', () => ({ listUpcomingEvents: () => Promise.resolve([]) }))
vi.mock('../api/social', () => ({
  listFriends: () => Promise.resolve({ friends: [], incoming: [], outgoing: [], blocked: [] }),
}))

describe('Catch up for a new account', () => {
  it('welcomes, not welcomes back, and says once where to start', async () => {
    await act(() => refreshConversations(() => Promise.resolve([])))
    const { CatchUp } = await import('./CatchUp')
    render(<CatchUp currentUserId="u1" name="Ada" />)
    expect(await screen.findByRole('heading', { name: 'Welcome, Ada' })).toBeInTheDocument()
    expect(screen.getByText('Here is where to start.')).toBeInTheDocument()
    expect(screen.queryByText(/all caught up/)).toBeNull()
    expect(screen.getByText('Add friends to see what they are up to.')).toBeInTheDocument()
    expect(screen.getByText('Create or join')).toBeInTheDocument()
  })
})
