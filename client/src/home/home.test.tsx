// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UpcomingEvent } from '../api/events'
import { emitUserEventForTests } from '../gateway/userLive'
import {
  activeChannels,
  namesText,
  resetFriendsActivityForTests,
  type FriendVoice,
} from '../presence/friendsActivity'
import { endCall, useCall } from '../voice/call'
import { ActiveNow } from './ActiveNow'
import { joinVoiceChannel } from './joinVoice'
import { UpcomingEvents } from './UpcomingEvents'

const people = [
  { id: 'f1', display_name: 'Deniz' },
  { id: 'f2', display_name: 'Ali' },
  { id: 'x', display_name: 'Zeynep' },
]
const voice = (over: Partial<FriendVoice> = {}): FriendVoice => ({
  community_id: 'c1',
  community_name: 'Club',
  channel_id: 'v1',
  channel_name: 'Lounge',
  live: false,
  people,
  ...over,
})

afterEach(() => {
  act(() => {
    resetFriendsActivityForTests()
    endCall()
  })
})

describe("friends' activity (ADR 0047)", () => {
  it('one card a channel, friends by name, the busiest first', () => {
    const cards = activeChannels(
      new Map([
        ['f1', [voice({ live: true })]],
        ['f2', [voice()]],
        ['f3', [voice({ channel_id: 'v2', channel_name: 'Games', people: [people[2]] })]],
      ]),
    )
    expect(cards.map((c) => [c.channel_name, c.friends, c.live])).toEqual([
      ['Lounge', ['f2', 'f1'], ['f1']],
      ['Games', ['f3'], []],
    ])
    expect(namesText(['Deniz'])).toBe('Deniz')
    expect(namesText(['Deniz', 'Ali', 'Ece'])).toBe('Deniz, Ali and Ece')
  })

  it('shows friends in voice live, and joins from Home', async () => {
    const join = vi.fn(async () => {})
    render(<ActiveNow join={join} />)
    expect(screen.getByText(/It is quiet for now/)).toBeInTheDocument()

    act(() => emitUserEventForTests('friends_activity', { activity: { f1: [voice()] } }))
    act(() =>
      emitUserEventForTests('friend_activity', { user_id: 'f2', voice: [voice({ live: true })] }),
    )
    const card = within(screen.getByRole('list', { name: 'Friends in voice channels' })).getByRole(
      'listitem',
    )
    expect(card).toHaveTextContent('Lounge')
    expect(card).toHaveTextContent('Club')
    expect(card).toHaveTextContent('Ali and Deniz')
    expect(within(card).getByText('LIVE')).toBeInTheDocument()
    expect(within(card).getByRole('img', { name: '3 in the channel' })).toBeInTheDocument()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Join Lounge' })))
    expect(join).toHaveBeenCalledWith('c1', 'v1')

    // Leaving clears it.
    act(() => emitUserEventForTests('friend_activity', { user_id: 'f1', voice: [] }))
    act(() => emitUserEventForTests('friend_activity', { user_id: 'f2', voice: [] }))
    expect(screen.getByText(/It is quiet for now/)).toBeInTheDocument()
  })

  it('says why a join failed', async () => {
    act(() => emitUserEventForTests('friends_activity', { activity: { f1: [voice()] } }))
    render(<ActiveNow join={() => Promise.reject(new Error('That voice channel is gone.'))} />)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Join Lounge' })))
    expect(screen.getByRole('alert')).toHaveTextContent('That voice channel is gone.')
  })

  it('joining starts the call with the channel, wherever the user is', async () => {
    const seen: (string | undefined)[] = []
    function Probe() {
      seen.push(useCall()?.channel.id)
      return null
    }
    render(<Probe />)
    const channel = { id: 'v1', kind: 'voice', name: 'Lounge', capacity: 8 }
    const api = {
      getCommunity: vi.fn(async () => ({
        community: { id: 'c1', name: 'Club' },
        channels: [channel],
      })),
      requestChannelJoin: vi.fn(async () => ({ token: 't', url: 'u', room: 'r', identity: 'i' })),
    }
    await act(() => joinVoiceChannel('c1', 'v1', api as never))
    expect(api.requestChannelJoin).toHaveBeenCalledWith('v1')
    expect(seen.at(-1)).toBe('v1')
    await expect(joinVoiceChannel('c1', 'gone', api as never)).rejects.toThrow('gone')
  })
})

describe('upcoming events (ADR 0047)', () => {
  const event = (over: Partial<UpcomingEvent>): UpcomingEvent => ({
    id: 'e1',
    title: 'Game night',
    description: null,
    channel_id: 'v1',
    location: null,
    starts_at: new Date(Date.now() + 3600_000).toISOString(),
    ends_at: null,
    end_at: new Date(Date.now() + 4 * 3600_000).toISOString(),
    status: 'scheduled',
    creator: null,
    interested: [],
    community_id: 'c1',
    community_name: 'Club',
    channel_name: 'Lounge',
    ...over,
  })

  it('lists what is on now and soon, each opening its community', async () => {
    const load = vi.fn(async () => [
      event({ id: 'e0', title: 'Quiz', status: 'live' }),
      event({ channel_id: null, channel_name: null, location: 'Park' }),
    ])
    render(<UpcomingEvents load={load} />)
    const list = await screen.findByRole('list', { name: 'Upcoming events' })
    const [live, soon] = within(list).getAllByRole('link')
    expect(live).toHaveTextContent('Now')
    expect(live).toHaveTextContent('Club · Lounge')
    expect(soon).toHaveTextContent(/^(Today|Tomorrow) \d\d:\d\dGame nightClub · Park$/)
    expect(soon).toHaveAttribute('href', '/c/c1')

    // An event starting is told on the user's topic: the list is loaded again.
    act(() => emitUserEventForTests('event_started', {}))
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('says when nothing is planned', async () => {
    render(<UpcomingEvents load={async () => []} />)
    expect(
      await screen.findByText('Nothing planned this week in your communities.'),
    ).toBeInTheDocument()
  })
})
