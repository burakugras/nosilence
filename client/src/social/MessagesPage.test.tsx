// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MessagesPage } from './MessagesPage'

const created: string[][] = []
vi.mock('../api/social', () => ({
  listFriends: () =>
    Promise.resolve({
      friends: [
        { id: 'u2', display_name: 'Ayşe', username: 'ayse' },
        { id: 'u3', display_name: 'Cem', username: 'cem' },
        { id: 'u4', display_name: 'Deniz', username: null },
      ],
    }),
}))
vi.mock('../api/conversations', () => ({
  createGroup: (ids: string[]) => {
    created.push(ids)
    return Promise.resolve('g1')
  },
}))
vi.mock('../router', () => ({ navigate: () => {} }))

describe('a new group', () => {
  it('friends are cards; the chosen show as chips that take them out again', async () => {
    render(<MessagesPage />)
    const ayse = await screen.findByRole('checkbox', { name: 'Ayşe @ayse' })
    const create = screen.getByRole('button', { name: 'Create group' })
    expect(create).toBeDisabled()
    fireEvent.click(ayse)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Cem @cem' }))
    const chips = screen.getByRole('list', { name: 'Chosen' })
    expect(within(chips).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByText('Chosen 2 of 9')).toBeInTheDocument()
    expect(create).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Take Ayşe out' }))
    expect(ayse).not.toBeChecked()
    expect(create).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Deniz' }))
    fireEvent.click(create)
    await vi.waitFor(() => expect(created).toEqual([['u3', 'u4']]))
  })
})
