// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConversationSummary } from '../api/conversations'
import { emitUserEventForTests } from '../gateway/userLive'
import { ChooseUsernamePage } from './ChooseUsernamePage'
import { ConversationPage } from './ConversationPage'
import { refreshConversations } from './conversationsStore'
import { FriendsPage } from './FriendsPage'
import { followFriends } from './friendsStore'
import { HomeSidebar } from '../layout/HomeSidebar'
import { CommunityNav } from '../layout/CommunityNav'
import { setLevelsForTests } from '../notifications/levels'

const calls: string[] = []
const friends = {
  friends: [{ id: 'u2', display_name: 'Ayşe', username: 'ayse' }],
  incoming: [{ id: 'u3', display_name: 'Cem', username: 'cem' }],
  outgoing: [],
  blocked: [],
}

vi.mock('../api/social', () => ({
  setUsername: (name: string) => {
    calls.push(`username ${name}`)
    return Promise.resolve({ id: 'u1', email: 'b@x', display_name: 'Burak', username: name })
  },
  listFriends: () => Promise.resolve(friends),
  requestFriend: (target: { username: string }) => {
    calls.push(`request ${target.username}`)
    return Promise.resolve('requested')
  },
  acceptFriend: (id: string) => {
    calls.push(`accept ${id}`)
    return Promise.resolve()
  },
  removeFriend: () => Promise.resolve(),
  blockUser: (id: string) => {
    calls.push(`block ${id}`)
    return Promise.resolve()
  },
  unblockUser: () => Promise.resolve(),
}))

const direct: ConversationSummary = {
  id: 'd1',
  kind: 'direct',
  name: null,
  owner_id: null,
  members: [
    { id: 'u1', display_name: 'Burak', username: 'burak' },
    { id: 'u2', display_name: 'Ayşe', username: 'ayse' },
  ],
  last_message_at: null,
  unread: 0,
}

// The screens, not the encryption (keys/*.test.ts covers it): messages as they are.
vi.mock('../keys/sealedMessages', async () => {
  const { conversationApi } = await import('../api/conversations')
  return {
    conversationMessages: () => conversationApi,
    openMessage: (_p: unknown, m: unknown) => Promise.resolve(m),
  }
})

vi.mock('../api/conversations', async (original) => ({
  ...(await original<typeof import('../api/conversations')>()),
  listConversations: () => Promise.resolve([direct]),
  openDirect: () => Promise.resolve('d1'),
  conversationApi: {
    list: () =>
      Promise.resolve({
        messages: [
          {
            id: 'm1',
            seq: 1,
            channel_id: 'd1',
            text: 'selam',
            author: { id: 'u2', display_name: 'Ayşe' },
            inserted_at: '2026-11-26T10:00:00Z',
          },
        ],
        has_more: false,
        read: { message_id: 'm1', seq: 1 },
      }),
    send: () => Promise.reject(new Error('not used')),
    edit: () => Promise.reject(new Error('not used')),
    remove: () => Promise.resolve(),
    markRead: () => Promise.resolve(),
    pins: () => Promise.resolve([]),
  },
}))

/** Says yes in the app's confirm dialog (ADR 0097). */
const confirmWith = async (action: string) =>
  fireEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', { name: action }),
  )

describe('social pages', () => {
  beforeEach(async () => {
    calls.length = 0
    // The list is kept between renders: start each test from the server's one,
    // not what the test before left (ADR 0147).
    await refreshConversations(() => Promise.resolve([direct]))
  })

  it('a username is checked before it is sent', async () => {
    const onDone = vi.fn()
    render(
      <ChooseUsernamePage
        user={{ id: 'u1', email: 'b@x', display_name: 'Burak' }}
        onDone={onDone}
      />,
    )
    const field = screen.getByLabelText('Username')
    fireEvent.change(field, { target: { value: 'a..b' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save username' }))
    expect(
      await screen.findByText('No dot at the start or end, and not two in a row.'),
    ).toBeInTheDocument()
    expect(calls).toEqual([])

    fireEvent.change(field, { target: { value: 'Burak.U' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save username' }))
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(calls).toEqual(['username Burak.U'])
  })

  it('friends: add by username, accept, block', async () => {
    render(<FriendsPage />)
    // A request waiting: the page opens on Pending, which counts it.
    const pending = await screen.findByRole('tab', { name: 'Pending, 1 request' })
    expect(pending).toHaveAttribute('aria-selected', 'true')
    const incoming = screen.getByRole('list', { name: 'Requests to you' })
    fireEvent.click(within(incoming).getByRole('button', { name: 'Accept' }))

    fireEvent.change(screen.getByLabelText('Add a friend by username'), {
      target: { value: '@deniz' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    expect(
      await screen.findByText('Request sent to @deniz. It waits under Pending.'),
    ).toBeInTheDocument()
    // Pending shows, where the request is (ADR 0106).
    expect(screen.getByRole('tab', { name: /^Pending/ })).toHaveAttribute('aria-selected', 'true')

    // Nobody is online: Online says so; All lists everyone.
    fireEvent.click(screen.getByRole('tab', { name: /^Online/ }))
    expect(screen.getByText('None of your friends is online right now.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /^All/ }))
    const list = screen.getByRole('list', { name: 'Friends — 1' })
    // Removing and blocking are in the row's menu (ADR 0075).
    fireEvent.click(within(list).getByRole('button', { name: 'More for Ayşe' }))
    fireEvent.click(screen.getByRole('button', { name: 'Block' }))
    await confirmWith('Block')
    await vi.waitFor(() => expect(calls).toEqual(['accept u3', 'request deniz', 'block u2']))

    fireEvent.click(screen.getByRole('tab', { name: /^Blocked/ }))
    expect(screen.getByText('Nobody is blocked.')).toBeInTheDocument()
  })

  it("the user's own username is said to be theirs, and nothing is sent (ADR 0106)", async () => {
    render(<FriendsPage username="Burak" />)
    await screen.findByRole('list', { name: 'Requests to you' })
    fireEvent.change(screen.getByLabelText('Add a friend by username'), {
      target: { value: '@burak' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('That is your own username.')
    expect(calls).toEqual([])
  })

  it('a long username is set smaller in its card, a short one large (ADR 0106)', async () => {
    const { unmount } = render(<FriendsPage username="ada" />)
    expect(await screen.findByText('@ada')).toHaveClass('friends-share-name')
    expect(screen.getByText('@ada')).not.toHaveClass('long')
    unmount()
    render(<FriendsPage username="e2e_tourdark_mxyhl25x" />)
    expect(await screen.findByText('@e2e_tourdark_mxyhl25x')).toHaveClass('long')
  })

  it('a message line keeps its place: nothing below moves when a result shows', async () => {
    render(<FriendsPage />)
    await screen.findByRole('list', { name: 'Requests to you' })
    const form = screen.getByRole('form', { name: 'Add a friend' })
    const slot = form.nextElementSibling!
    expect(slot).toHaveClass('message-slot')
    expect(slot).toBeEmptyDOMElement()

    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    expect(within(slot as HTMLElement).getByRole('alert')).toHaveTextContent('Type a username.')
    fireEvent.change(screen.getByLabelText('Add a friend by username'), {
      target: { value: 'deniz' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    // The error stays until the result replaces it, in the same place.
    expect(await within(slot as HTMLElement).findByRole('status')).toHaveTextContent(
      'Request sent to @deniz.',
    )
    expect(within(slot as HTMLElement).queryByRole('alert')).toBeNull()
  })

  it('friend requests waiting count on Home and on the Friends row, live', async () => {
    const stop = followFriends()
    render(
      <>
        <CommunityNav path="/c/x" currentUserId="u1" />
        <HomeSidebar path="/c/x" currentUserId="u1" />
      </>,
    )
    expect(await screen.findByRole('link', { name: 'Home, 1 unread' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Friends, 1 friend request' })).toBeInTheDocument()

    friends.incoming = []
    act(() => emitUserEventForTests('friends_changed', {}))
    expect(await screen.findByRole('link', { name: 'Home' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Friends' })).toBeInTheDocument()
    friends.incoming = [{ id: 'u3', display_name: 'Cem', username: 'cem' }]
    stop()
  })

  it("a conversation's own level shows in the list; muted fades and hides its count (ADR 0115)", async () => {
    const group: ConversationSummary = {
      ...direct,
      id: 'g1',
      kind: 'group',
      unread: 3,
      members: [...direct.members, { id: 'u3', display_name: 'Cem', username: null }],
    }
    setLevelsForTests([
      { type: 'conversation', id: 'd1', level: 'mentions', until: null },
      { type: 'conversation', id: 'g1', level: 'none', until: null },
    ])
    await refreshConversations(() => Promise.resolve([{ ...direct, unread: 2 }, group]))
    render(<HomeSidebar path="/c/x" currentUserId="u1" />)
    const ayse = await screen.findByRole('link', { name: 'Ayşe, 2 unread, Only mentions' })
    expect(ayse).toHaveClass('unread')
    expect(ayse.querySelector('.level-mark')).toHaveAttribute('title', 'Only mentions')
    const muted = screen.getByRole('link', { name: /, Nothing$/ })
    expect(muted).toHaveClass('muted')
    expect(muted).not.toHaveClass('unread')
    expect(muted.querySelector('.unread-count')).toBeNull()
    setLevelsForTests([])
    expect(await screen.findByRole('link', { name: 'Ayşe, 2 unread' })).not.toBeNull()
  })

  it('a group: a count under the title, its people with pictures, calm tools (ADR 0109)', async () => {
    const group: ConversationSummary = {
      ...direct,
      id: 'g1',
      kind: 'group',
      owner_id: 'u1',
      members: [
        { id: 'u1', display_name: 'Burak', username: 'burak' },
        { id: 'u2', display_name: 'Ayşe', username: 'ayse' },
        { id: 'u3', display_name: 'Cem', username: null },
      ],
    }
    await refreshConversations(() => Promise.resolve([direct, group]))
    render(<ConversationPage id="g1" currentUserId="u1" />)
    // The title has the names; the line under it counts them instead.
    expect(await screen.findByText('3 people')).toBeInTheDocument()
    expect(screen.queryByText('Burak, Ayşe, Cem')).toBeNull()

    fireEvent.click(screen.getByText('Group: 3 people'))
    const people = screen.getByRole('list', { name: 'Group members' })
    const rows = within(people).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows[1].querySelector('.avatar')).not.toBeNull()
    expect(within(rows[1]).getByText('@ayse')).toBeInTheDocument()
    // The creator removes others, not themself; each button names who.
    expect(within(rows[0]).queryByRole('button')).toBeNull()
    expect(within(rows[1]).getByRole('button', { name: 'Remove Ayşe' })).toHaveClass(
      'secondary',
      'calm-danger',
    )
    expect(screen.getByRole('button', { name: 'Leave group' })).toHaveClass('calm-danger')
  })

  it('a conversation shows its messages and live ones, end-to-end encrypted (ADR 0031)', async () => {
    await refreshConversations(() => Promise.resolve([direct]))
    render(<ConversationPage id="d1" currentUserId="u1" />)
    expect(await screen.findByText('selam')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Ayşe' })).toBeInTheDocument()
    expect(screen.queryByText(/not end-to-end encrypted/)).toBeNull()

    act(() =>
      emitUserEventForTests('dm_created', {
        id: 'm2',
        seq: 2,
        conversation_id: 'd1',
        text: 'nasılsın?',
        author: { id: 'u2', display_name: 'Ayşe' },
        inserted_at: '2026-11-26T10:01:00Z',
      }),
    )
    expect(await screen.findByText('nasılsın?')).toBeInTheDocument()

    // Another conversation's message does not show here.
    act(() =>
      emitUserEventForTests('dm_created', {
        id: 'm3',
        seq: 3,
        conversation_id: 'other',
        text: 'başka',
        author: { id: 'u3', display_name: 'Cem' },
        inserted_at: '2026-11-26T10:02:00Z',
      }),
    )
    expect(screen.queryByText('başka')).toBeNull()
  })
})
