// SPDX-License-Identifier: AGPL-3.0-only
// A person's card (ADR 0069): names, band and picture; what can be done with
// them, and never what is done already.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setFriendshipsForTests } from './friendsStore'
import { PersonCard } from './PersonCard'

const api = vi.hoisted(() => ({
  openDirect: vi.fn(() => Promise.resolve('d1')),
  requestFriend: vi.fn(() => Promise.resolve('requested')),
  blockUser: vi.fn(() => Promise.resolve()),
  navigate: vi.fn(),
}))
vi.mock('../api/conversations', () => ({ openDirect: api.openDirect }))
vi.mock('../api/social', () => ({
  requestFriend: api.requestFriend,
  blockUser: api.blockUser,
  listFriends: () => Promise.resolve({ friends: [], incoming: [], outgoing: [], blocked: [] }),
}))
vi.mock('../router', async (original) => ({
  ...(await original<typeof import('../router')>()),
  navigate: api.navigate,
}))

const elif = { id: 'u2', display_name: 'Elif', username: 'elif', avatar: null }

function show(person = elif) {
  const anchor = document.createElement('button')
  document.body.append(anchor)
  const onClose = vi.fn()
  render(<PersonCard person={person} anchor={anchor} currentUserId="u1" onClose={onClose} />)
  return { onClose }
}

afterEach(() => act(() => setFriendshipsForTests([])))

describe('a person’s card (ADR 0069)', () => {
  it('shows their band, picture and names; Message opens the direct conversation', async () => {
    const { onClose } = show()
    const card = screen.getByRole('dialog', { name: 'Elif' })
    expect(card).toHaveTextContent('Elif')
    expect(card).toHaveTextContent('@elif')
    expect(card.querySelector('.person-card-band')).not.toBeNull()
    expect(card.querySelector('.avatar')).not.toBeNull()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Message' })))
    expect(api.openDirect).toHaveBeenCalledWith('u2')
    expect(api.navigate).toHaveBeenCalledWith('/messages/d1')
    expect(onClose).toHaveBeenCalled()
  })

  it('offers a ban only where the user runs the place (ADR 0213)', () => {
    const onBan = vi.fn()
    const card = (ban?: () => void) => (
      <PersonCard
        person={elif}
        anchor={document.body}
        currentUserId="u1"
        onBan={ban}
        onClose={() => undefined}
      />
    )
    const { rerender } = render(card())
    expect(screen.queryByRole('button', { name: 'Ban…' })).toBeNull()
    rerender(card(onBan))
    fireEvent.click(screen.getByRole('button', { name: 'Ban…' }))
    expect(onBan).toHaveBeenCalled()
  })

  it('Add friend sends a request and says so, the card staying open', async () => {
    const { onClose } = show()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add friend' })))
    expect(api.requestFriend).toHaveBeenCalledWith({ user_id: 'u2' })
    expect(screen.getByRole('status')).toHaveTextContent('Friend request sent.')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('a friend, or a request sent, is shown instead of Add friend', () => {
    act(() => setFriendshipsForTests([['u2', 'friend']]))
    show()
    expect(screen.queryByRole('button', { name: 'Add friend' })).toBeNull()
    // Said in the head, with the status, not as a line among the actions (ADR 0087).
    expect(screen.getByText('Friends').closest('.person-card-line')).not.toBeNull()
    expect(screen.getByText('Friends').closest('.menu')).toBeNull()
    act(() => setFriendshipsForTests([['u2', 'sent']]))
    expect(screen.getByText('Friend request sent')).toBeInTheDocument()
    act(() => setFriendshipsForTests([['u2', 'asked']]))
    expect(screen.getByRole('button', { name: 'Accept friend request' })).toBeInTheDocument()
  })

  it('on the user’s own card: edit the profile, nothing else', () => {
    show({ ...elif, id: 'u1' })
    expect(screen.getByRole('button', { name: 'Edit profile' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Message' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Block' })).toBeNull()
  })
})
