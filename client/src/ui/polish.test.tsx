// SPDX-License-Identifier: AGPL-3.0-only
// The polish of ADR 0068: generated pictures, the profile card, the user's
// @username beside the friends list, and ways on from an empty Catch up.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { figureFor } from './colors'

vi.mock('../api/places', () => ({
  listPlaces: () => Promise.resolve({ communities: [], channels: [] }),
}))
vi.mock('../api/events', () => ({ listUpcomingEvents: () => Promise.resolve([]) }))
vi.mock('../api/conversations', () => ({
  listConversations: () => Promise.resolve([]),
  openDirect: vi.fn(),
}))
vi.mock('../api/social', () => ({
  listFriends: () =>
    Promise.resolve({
      friends: [{ id: 'f1', display_name: 'Elif', username: 'elif', avatar: null }],
      incoming: [],
      outgoing: [],
      blocked: [],
    }),
}))
const router = vi.hoisted(() => ({ navigate: vi.fn() }))
vi.mock('../router', async (original) => ({
  ...(await original<typeof import('../router')>()),
  navigate: router.navigate,
}))

describe('generated pictures (ADR 0068)', () => {
  it('the same id always gets the same picture; ids spread over the layouts and colours', () => {
    expect(figureFor('u-1')).toEqual(figureFor('u-1'))
    const figures = Array.from({ length: 200 }, (_, i) => figureFor(`user-${i}`))
    expect(new Set(figures.map((f) => f.layout)).size).toBe(6)
    expect(new Set(figures.map((f) => f.turn)).size).toBe(4)
    expect(new Set(figures.map((f) => f.bg)).size).toBe(8)
    // The accent is always another colour than the shape's.
    expect(figures.every((f) => f.accent !== f.fg)).toBe(true)
  })

  it('a person without a picture gets their pattern, not a photo', async () => {
    const { Avatar } = await import('./Avatar')
    const { container } = render(<Avatar id="u-1" name="Ada" />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('svg.avatar-figure g')).not.toBeNull()
  })
})

describe('the friends page (ADR 0068)', () => {
  it('shows the user’s own @username and copies it', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.assign(navigator, { clipboard: { writeText } })
    const { FriendsPage } = await import('../social/FriendsPage')
    const { Toaster } = await import('./Toaster')
    render(
      <>
        <FriendsPage username="burak" />
        <Toaster />
      </>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Add a friend' }))
    const card = await screen.findByRole('complementary', { name: 'Your username' })
    expect(card).toHaveTextContent('@burak')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy' })))
    expect(writeText).toHaveBeenCalledWith('@burak')
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()
    // Said in a toast (ADR 0070).
    expect(screen.getByText('Username copied')).toBeInTheDocument()
  })
})

describe('an empty Catch up (ADR 0068)', () => {
  it('offers three ways on', async () => {
    const { CatchUp } = await import('../home/CatchUp')
    const { useSwitcherOpen } = await import('../switcher/switcherStore')
    const { useCreateJoinOpen } = await import('../communities/createJoinStore')
    let switcher = false
    let createJoin = false
    function Probe() {
      switcher = useSwitcherOpen()
      createJoin = useCreateJoinOpen()
      return null
    }
    render(
      <>
        <CatchUp currentUserId="u1" name="Burak" />
        <Probe />
      </>,
    )
    await screen.findByRole('list', { name: 'Ideas' })
    fireEvent.click(screen.getByRole('button', { name: /^Find a channel or person/ }))
    expect(switcher).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /^Add a friend/ }))
    expect(router.navigate).toHaveBeenCalledWith('/friends')
    fireEvent.click(screen.getByRole('button', { name: /^Create or join/ }))
    expect(createJoin).toBe(true)
  })
})

describe('the profile card (ADR 0068)', () => {
  it('shows how others see the user: band, picture, names and status', async () => {
    const { setMyProfile } = await import('../presence/myProfile')
    const { ProfileSection } = await import('../settings/ProfileSection')
    const user = {
      id: 'u1',
      display_name: 'Burak',
      username: 'burak',
      status_text: 'Building things',
    }
    act(() => setMyProfile(user as never))
    render(<ProfileSection user={user as never} onChange={() => {}} />)
    const card = screen.getByRole('figure', { name: 'How others see you' })
    expect(card).toHaveTextContent('Burak')
    expect(card).toHaveTextContent('@burak')
    expect(card).toHaveTextContent('Building things')
    expect(card.querySelector('.profile-card-banner circle')).not.toBeNull()
  })
})
