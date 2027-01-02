// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ConversationSummary } from '../api/conversations'
import type { Places } from '../api/places'
import { emitUserEventForTests } from '../gateway/userLive'
import { resetFriendsActivityForTests } from '../presence/friendsActivity'
import {
  catchUpGroups,
  duration,
  friendsDoing,
  lastPlaces,
  roomsOf,
  summary,
} from './catchUpGroups'

const places: Places = {
  communities: [{ id: 'c1', name: 'Weekend Raiders' }],
  channels: [
    { id: 't1', name: 'general', kind: 'text', community_id: 'c1', unread: 2, mentions: 0 },
    { id: 't2', name: 'plans', kind: 'text', community_id: 'c1', unread: 3, mentions: 1 },
    { id: 't3', name: 'quiet', kind: 'text', community_id: 'c1', unread: 0, mentions: 0 },
    { id: 'v1', name: 'Lounge', kind: 'voice', community_id: 'c1', unread: 0, mentions: 0 },
  ],
}
const dm: ConversationSummary = {
  id: 'd1',
  kind: 'direct',
  name: null,
  owner_id: null,
  members: [
    { id: 'u1', display_name: 'Burak', username: 'burak' },
    { id: 'u2', display_name: 'Elif', username: 'elif' },
  ],
  last_message_at: '2026-12-10T10:00:00Z',
  unread: 1,
}

describe('catch up groups (ADR 0056)', () => {
  const input = { places, conversations: [dm], currentUserId: 'u1', title: () => 'Elif' }

  it('mentions first, then direct messages, then channels by count', () => {
    const groups = catchUpGroups(input)
    expect(groups.map((g) => [g.title, g.place, g.count, g.mentions])).toEqual([
      ['# plans', 'Weekend Raiders', 3, 1],
      ['Elif', 'Direct message', 1, 0],
      ['# general', 'Weekend Raiders', 2, 0],
    ])
    expect(groups[0].href).toBe('/c/c1/t2')
    expect(summary(groups)).toBe('6 new messages in 3 places')
    // Each row is marked with its community, or the person (ADR 0087).
    expect(groups[0].mark).toEqual({ community: 'c1' })
    expect(groups[1].mark).toMatchObject({ person: { id: 'u2', name: 'Elif' } })
  })

  it('where you left off: the last places visited, then conversations (ADR 0168)', () => {
    const titles = (visited: string[]) => lastPlaces({ ...input, visited }).map((g) => g.title)
    // A place that is gone, and a voice room, are left out.
    expect(titles(['/c/c1/gone', '/c/c1/v1', '/c/c1/t3'])).toEqual(['# quiet', 'Elif'])
    expect(titles(['/messages/d1', '/c/c1/t1', '/c/c1/t2', '/c/c1/t3'])).toEqual([
      'Elif',
      '# general',
      '# plans',
    ])
    const never = { ...dm, last_message_at: null }
    expect(lastPlaces({ ...input, conversations: [never], visited: [] })).toEqual([])
  })

  it('rooms: those friends are in, then quiet ones, one a community (ADR 0168)', () => {
    const two: Places = {
      communities: [...places.communities, { id: 'c2', name: 'Club' }],
      channels: [
        ...places.channels,
        { id: 'v2', name: 'Table', kind: 'voice', community_id: 'c1', unread: 0, mentions: 0 },
        { id: 'v3', name: 'Bar', kind: 'voice', community_id: 'c2', unread: 0, mentions: 0 },
      ],
    }
    expect(roomsOf([], two).map((r) => r.name)).toEqual(['Lounge', 'Bar'])
    const used = {
      community_id: 'c1',
      community_name: 'Weekend Raiders',
      channel_id: 'v1',
      channel_name: 'Lounge',
      people: [
        { id: 'f1', display_name: 'Mert' },
        { id: 'x', display_name: 'Zeynep' },
      ],
      friends: ['f1'],
      live: ['f1'],
    }
    const rooms = roomsOf([used], two)
    expect(rooms.map((r) => [r.name, r.people.length, r.sharing])).toEqual([
      ['Lounge', 2, ['Mert']],
      ['Table', 0, []],
    ])
    // Every room with friends shows; then there is no place for a quiet one.
    const three = ['a', 'b', 'c'].map((id) => ({ ...used, channel_id: id }))
    expect(roomsOf(three, two)).toHaveLength(3)
    expect(roomsOf([], undefined)).toEqual([])
  })

  it('leaves out what was marked read, and says when all is caught up', () => {
    const groups = catchUpGroups({
      places,
      currentUserId: 'u1',
      title: () => '',
      dismissed: new Set(['channel:t1', 'channel:t2']),
    })
    expect(groups).toEqual([])
    expect(summary(groups, 3 * 3600_000)).toBe('Away for 3 hours · You are all caught up.')
    expect(duration(25 * 60_000)).toBe('25 minutes')
  })
})

// The page itself, with the server and the keys stood in for.
const api = vi.hoisted(() => ({
  markRead: vi.fn(() => Promise.resolve()),
}))
vi.mock('../api/places', () => ({ listPlaces: () => Promise.resolve(places) }))
vi.mock('../api/communities', async (original) => ({
  ...(await original<typeof import('../api/communities')>()),
  listMembers: () =>
    Promise.resolve([{ user_id: 'u1', display_name: 'Burak', username: 'burak', role: 'owner' }]),
}))
vi.mock('../api/events', () => ({ listUpcomingEvents: () => Promise.resolve([]) }))
vi.mock('../api/social', () => ({
  listFriends: () => Promise.resolve({ friends: [], incoming: [], outgoing: [], blocked: [] }),
}))
/** What a test makes the newest of a channel, other than the usual. */
const newestIn = vi.hoisted(() => ({}) as Record<string, Record<string, unknown>>)
vi.mock('../keys/sealedMessages', () => {
  const list = (id: string) =>
    Promise.resolve({
      messages: [
        {
          id: `${id}-last`,
          text: id === 't2' ? '@burak lead the second phase?' : 'see you tonight',
          mentions: id === 't2' ? ['u1'] : undefined,
          author: { id: 'u3', display_name: 'Mert' },
          inserted_at: '2026-12-10T10:00:00Z',
          ...newestIn[id],
        },
      ],
      has_more: false,
    })
  return {
    channelApi: () => ({ list, markRead: api.markRead }),
    conversationMessages: () => ({ list, markRead: api.markRead }),
  }
})

afterEach(() => {
  act(() => resetFriendsActivityForTests())
})

describe('what friends are doing (ADR 0056)', () => {
  it('voice first, then a status text, then the status; offline friends left out', () => {
    const now = Date.parse('2026-12-10T12:00:00Z')
    const friends = ['Ada', 'Bora', 'Cem', 'Deniz', 'Ece'].map((n) => ({
      id: n.toLowerCase(),
      display_name: n,
      username: n.toLowerCase(),
    }))
    const presence = new Map([
      ['ada', { status: 'idle' as const, status_text: null, status_expires_at: null }],
      ['bora', { status: 'online' as const, status_text: 'Raid tonight', status_expires_at: null }],
      [
        'cem',
        { status: 'dnd' as const, status_text: 'Old', status_expires_at: '2026-12-10T11:00:00Z' },
      ],
      ['ece', { status: 'online' as const, status_text: null, status_expires_at: null }],
    ])
    const room = {
      community_id: 'c1',
      community_name: 'Weekend Raiders',
      channel_id: 'v1',
      channel_name: 'Strategy table',
      people: [],
    }
    const activity = new Map([['ece', [{ ...room, live: true }]]])
    const rows = friendsDoing(friends, presence, activity, now)
    expect(rows.map((r) => [r.name, r.what])).toEqual([
      ['Ece', 'Sharing their screen in Strategy table'],
      ['Bora', 'Raid tonight'],
      ['Cem', 'Do not disturb'],
      ['Ada', 'Idle'],
    ])
    expect(rows[0]).toMatchObject({ where: 'Weekend Raiders', href: '/c/c1/v1' })
  })
})

describe('mentions in plain text (ADR 0089)', () => {
  it('writes known usernames as display names, leaving others and look-alikes', async () => {
    const { namesForMentions } = await import('../communities/mentions')
    const people = [{ username: 'burak', display_name: 'Burak U' }]
    expect(namesForMentions('@burak and @BURAK, mail burak@x.io, @burakk', people)).toBe(
      '@Burak U and @Burak U, mail burak@x.io, @burakk',
    )
    expect(namesForMentions('@nobody here', [])).toBe('@nobody here')
  })
})

describe('the Catch up page', () => {
  it('shows six cards, and the rest when asked (ADR 0173)', async () => {
    const had = places.channels
    places.channels = Array.from({ length: 8 }, (_, i) => ({
      ...had[0],
      id: `m${i}`,
      name: `room-${i}`,
    }))
    try {
      const { CatchUp } = await import('./CatchUp')
      render(<CatchUp currentUserId="u1" name="Burak" />)
      const more = await screen.findByRole('button', { name: 'Show all (8)' })
      const list = screen.getByRole('list', { name: 'What is new' })
      expect(within(list).getAllByRole('listitem')).toHaveLength(6)
      await act(async () => fireEvent.click(more))
      expect(within(list).getAllByRole('listitem')).toHaveLength(8)
      expect(await within(list).findAllByText('see you tonight')).toHaveLength(8)
      expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull()
    } finally {
      places.channels = had
    }
  })

  it('shows each place with its newest message, and marks one read', async () => {
    const { CatchUp } = await import('./CatchUp')
    render(<CatchUp currentUserId="u1" name="Burak" />)
    expect(await screen.findByText('5 new messages in 2 places')).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'What is new' })
    const plans = within(list).getAllByRole('listitem')[0]
    expect(plans).toHaveTextContent('# plans')
    // The mention by the person's name, as in the channel (ADR 0089).
    expect(await within(plans).findByText('@Burak lead the second phase?')).toBeInTheDocument()

    await act(async () =>
      fireEvent.click(within(plans).getByRole('button', { name: 'Mark # plans read' })),
    )
    expect(api.markRead).toHaveBeenCalledWith('t2', 't2-last')
    expect(within(list).queryByText('# plans')).toBeNull()

    // With all of them read, where the user was last (ADR 0168): no counts.
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Mark # general read' })),
    )
    expect(screen.queryByRole('list', { name: 'What is new' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Mark all read' })).toBeNull()
  })

  it('a card marked read is back when something new comes (ADR 0215)', async () => {
    const { CatchUp } = await import('./CatchUp')
    render(<CatchUp currentUserId="u1" name="Burak" />)
    const read = await screen.findByRole('button', { name: 'Mark # general read' })
    await act(async () => fireEvent.click(read))
    expect(screen.queryByRole('button', { name: 'Mark # general read' })).toBeNull()
    // Edited there: nothing new to read.
    act(() => emitUserEventForTests('message_changed', { id: 'x', channel_id: 't1' }))
    expect(screen.queryByRole('button', { name: 'Mark # general read' })).toBeNull()
    act(() => emitUserEventForTests('notify', { community_id: 'c1', channel_id: 't1' }))
    expect(screen.getByRole('button', { name: 'Mark # general read' })).toBeInTheDocument()
  })

  it('deleted words go at once, edited and renamed ones are asked for again (ADR 0215)', async () => {
    const { CatchUp } = await import('./CatchUp')
    const was = { ...newestIn.t1 }
    render(<CatchUp currentUserId="u1" name="Burak" />)
    try {
      await screen.findByText('see you tonight')
      newestIn.t1 = { ...was, text: 'see you tomorrow' }
      act(() => emitUserEventForTests('message_changed', { id: 't1-last', channel_id: 't1' }))
      expect(await screen.findByText('see you tomorrow', {}, { timeout: 3000 })).toBeVisible()
      newestIn.t1 = { ...newestIn.t1, id: 't1-before', text: 'the one before' }
      act(() => emitUserEventForTests('messages_gone', { ids: ['t1-last'] }))
      expect(screen.queryByText('see you tomorrow')).toBeNull()
      expect(await screen.findByText('the one before', {}, { timeout: 3000 })).toBeVisible()
      newestIn.t1 = { ...newestIn.t1, author: { id: 'u3', display_name: 'Mert K' } }
      act(() => emitUserEventForTests('person_changed', { user_id: 'u3' }))
      expect(await screen.findByText('Mert K', {}, { timeout: 3000 })).toBeVisible()
    } finally {
      newestIn.t1 = was
    }
  })

  it('shows friends talking in voice, with Join', async () => {
    const { CatchUp } = await import('./CatchUp')
    const join = vi.fn(async () => {})
    render(<CatchUp currentUserId="u1" name="Burak" join={join} />)
    act(() =>
      emitUserEventForTests('friends_activity', {
        activity: {
          f1: [
            {
              community_id: 'c1',
              community_name: 'Weekend Raiders',
              channel_id: 'v7',
              channel_name: 'Strategy table',
              live: false,
              people: [{ id: 'f1', display_name: 'Mert' }],
            },
          ],
        },
      }),
    )
    const card = (await screen.findByText('Strategy table')).closest('li')!
    expect(card).toHaveTextContent('Mert')
    expect(card).toHaveTextContent('Weekend Raiders')
    expect(card).toHaveTextContent('1 person talking')
    // A quiet room beside it does not claim to be empty.
    expect(screen.getByText('Lounge').closest('li')).toHaveTextContent('no friends here yet')
    await act(async () => fireEvent.click(within(card).getByRole('button', { name: 'Join' })))
    expect(join).toHaveBeenCalledWith('c1', 'v7')
  })
})
