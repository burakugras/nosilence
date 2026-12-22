// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MessagesPage } from './MessagesPage'

const created: string[][] = []
const FRIENDS = [
  { id: 'u2', display_name: 'Ayşe', username: 'ayse' },
  { id: 'u3', display_name: 'Cem', username: 'cem' },
  { id: 'u4', display_name: 'Deniz', username: null },
]
const friends = vi.hoisted(() => ({ list: [] as unknown[] }))
vi.mock('../api/social', () => ({
  listFriends: () => Promise.resolve({ friends: friends.list }),
}))
vi.mock('../api/conversations', () => ({
  createGroup: (ids: string[]) => {
    created.push(ids)
    return Promise.resolve('g1')
  },
}))
vi.mock('../router', () => ({ navigate: () => {} }))

describe('a new group', () => {
  it('with fewer than two friends, says so and leads to Friends', async () => {
    friends.list = FRIENDS.slice(0, 1)
    render(<MessagesPage />)
    const link = await screen.findByRole('link', { name: 'Friends' })
    expect(link).toHaveAttribute('href', '/friends')
    expect(link.closest('.empty-state')).not.toBeNull()
  })

  it('friends are cards; the chosen show as chips that take them out again', async () => {
    friends.list = FRIENDS
    render(<MessagesPage />)
    const ayse = await screen.findByRole('checkbox', { name: 'Ayşe @ayse' })
    const create = screen.getByRole('button', { name: 'Create group' })
    fireEvent.click(ayse)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Cem @cem' }))
    const chips = screen.getByRole('list', { name: 'Chosen' })
    expect(within(chips).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByText('Chosen 2 of 9')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Take Ayşe out' }))
    expect(ayse).not.toBeChecked()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Deniz' }))
    fireEvent.click(create)
    await vi.waitFor(() => expect(created).toEqual([['u3', 'u4']]))
  })

  it('too few chosen is said under the friends, and the first one free takes the focus (ADR 0109)', async () => {
    friends.list = FRIENDS
    created.length = 0
    render(<MessagesPage />)
    const ayse = await screen.findByRole('checkbox', { name: 'Ayşe @ayse' })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Cem @cem' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create group' }))
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Choose at least two friends.')
    expect(screen.getByRole('group', { name: 'Friends to choose' })).toHaveAttribute(
      'aria-describedby',
      alert.id,
    )
    expect(ayse).toHaveFocus()
    expect(created).toEqual([])
    // Choosing someone clears it.
    fireEvent.click(ayse)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
