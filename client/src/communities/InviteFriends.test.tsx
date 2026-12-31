// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'
import { forgetKept } from '../data/memoryCache'
import { applyFriendEvent, resetFriendsPresenceForTests } from '../presence/friendsPresence'
import { forgetInvitedForTests } from './friendInvites'
import { InviteFriends } from './InviteFriends'

const person = (id: string, display_name: string) => ({
  id,
  display_name,
  username: display_name.toLowerCase(),
  avatar: null,
})
const server = vi.hoisted(() => ({
  friends: [] as unknown[],
  bans: [] as unknown[],
  active: [] as { id: string }[],
  made: [] as unknown[],
  revoked: [] as string[],
  sent: [] as unknown[][],
  members: [] as { user_id: string }[],
  open: (id: string) => Promise.resolve(`dm-${id}`),
  send: () => Promise.resolve(),
}))
vi.mock('../api/social', () => ({
  listFriends: () => Promise.resolve({ friends: server.friends }),
}))
vi.mock('../api/moderation', () => ({ listBans: () => Promise.resolve(server.bans) }))
vi.mock('../api/conversations', () => ({ openDirect: (id: string) => server.open(id) }))
vi.mock('../api/communities', () => ({
  createInvite: (_: string, options: unknown) => {
    server.made.push(options)
    const id = `i${server.made.length}`
    server.active.push({ id })
    return Promise.resolve({ invite: { id }, url: `https://nosilence.test/invite?token=${id}` })
  },
  listInvites: () => Promise.resolve(server.active),
  revokeInvite: (id: string) => {
    server.revoked.push(id)
    return Promise.resolve()
  },
}))
vi.mock('../keys/sealedMessages', () => ({
  conversationMessages: () => ({
    send: (...args: unknown[]) => {
      server.sent.push(args)
      return server.send()
    },
  }),
}))
vi.mock('./communityContext', () => ({
  useCommunity: () => ({
    community: { id: 'k1', name: 'Agalar' },
    members: server.members,
    membersReady: true,
  }),
}))

const names = () =>
  within(screen.getByRole('list'))
    .getAllByRole('button')
    .map((b) => b.getAttribute('aria-label'))

describe('InviteFriends (ADR 0199)', () => {
  beforeEach(() => {
    Object.assign(server, {
      friends: [person('a', 'Ayşe'), person('c', 'Cem'), person('d', 'Deniz')],
      bans: [],
      active: [],
      made: [],
      revoked: [],
      sent: [],
      members: [{ user_id: 'me' }],
      open: (id: string) => Promise.resolve(`dm-${id}`),
      send: () => Promise.resolve(),
    })
    forgetInvitedForTests()
    resetFriendsPresenceForTests()
    applyFriendEvent('friends_presence', { presence: { d: [{ status: 'online' }] } })
  })

  it('shows friends who can be invited, those online first; not members or the banned', async () => {
    server.friends.push(person('m', 'Mert'), person('b', 'Banu'))
    server.members = [{ user_id: 'm' }]
    server.bans = [{ user: { id: 'b' } }]
    render(<InviteFriends />)
    await screen.findByText('Deniz')
    expect(names()).toEqual(['Invite: Deniz', 'Invite: Ayşe', 'Invite: Cem'])
    expect(screen.queryByRole('searchbox')).toBeNull()
  })

  it('nobody moves under the pointer when someone comes online or joins', async () => {
    const { rerender } = render(<InviteFriends />)
    await screen.findByText('Deniz')
    act(() => applyFriendEvent('friend_presence', { user_id: 'c', metas: [{ status: 'online' }] }))
    server.members = [{ user_id: 'd' }]
    rerender(<InviteFriends />)
    expect(names()).toEqual(['Joined: Deniz', 'Invite: Ayşe', 'Invite: Cem'])
  })

  it('one press sends one link of one use, however often it is pressed', async () => {
    const { unmount } = render(<InviteFriends />)
    const button = await screen.findByRole('button', { name: 'Invite: Cem' })
    fireEvent.click(button)
    fireEvent.click(button)
    await screen.findByRole('button', { name: 'Invited: Cem' })
    fireEvent.click(button)
    expect(server.made).toEqual([{ expires_in_hours: 168, max_uses: 1 }])
    expect(server.sent).toEqual([
      [
        'dm-c',
        'Come and join Agalar: https://nosilence.test/invite?token=i1',
        { id: expect.any(String) },
      ],
    ])

    // Opened again it still says so; once the link is gone, a new one can go.
    unmount()
    const again = render(<InviteFriends />)
    await screen.findByRole('button', { name: 'Invited: Cem' })
    again.unmount()
    server.active = []
    render(<InviteFriends />)
    await screen.findByRole('button', { name: 'Invite: Cem' })
  })

  it('an answer that was lost: the same link and the same message again', async () => {
    server.send = () => Promise.reject(new TypeError('offline'))
    render(<InviteFriends />)
    fireEvent.click(await screen.findByRole('button', { name: 'Invite: Cem' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Cem: Could not send the invite.')
    server.send = () => Promise.resolve()
    fireEvent.click(screen.getByRole('button', { name: 'Invite: Cem' }))
    await screen.findByRole('button', { name: 'Invited: Cem' })
    expect(server.made).toHaveLength(1)
    expect(server.sent[1]).toEqual(server.sent[0])
    expect(server.revoked).toEqual([])
  })

  it('refused: no link stays open', async () => {
    const no = () => Promise.reject(new ApiError('You cannot message them.', 403))
    server.open = no
    render(<InviteFriends />)
    fireEvent.click(await screen.findByRole('button', { name: 'Invite: Cem' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Cem: You cannot message them.')
    expect(server.made).toEqual([])

    server.open = (id) => Promise.resolve(`dm-${id}`)
    server.send = no
    fireEvent.click(screen.getByRole('button', { name: 'Invite: Cem' }))
    await vi.waitFor(() => expect(server.revoked).toEqual(['i1']))
  })

  it('signing out forgets who was invited', async () => {
    const { unmount } = render(<InviteFriends />)
    fireEvent.click(await screen.findByRole('button', { name: 'Invite: Cem' }))
    await screen.findByRole('button', { name: 'Invited: Cem' })
    unmount()
    forgetKept()
    render(<InviteFriends />)
    await screen.findByRole('button', { name: 'Invite: Cem' })
  })

  it('with many friends one can be searched; with none it says so', async () => {
    server.friends = Array.from({ length: 7 }, (_, i) => person(`f${i}`, `Friend${i}`))
    const { unmount } = render(<InviteFriends />)
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'friend3' } })
    expect(names()).toEqual(['Invite: Friend3'])
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } })
    expect(screen.getByText('No friend matches.')).toBeInTheDocument()
    unmount()

    server.friends = []
    const none = render(<InviteFriends />)
    await screen.findByText(/No friends to invite yet/)
    none.unmount()

    server.friends = [person('m', 'Mert')]
    server.members = [{ user_id: 'm' }]
    render(<InviteFriends />)
    await screen.findByText('All your friends are already here.')
  })
})
