// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CommunityListener, ConnectCommunity, OnlineMember } from '../gateway/types'
import type { ReadyAnswer } from '../gateway/types'
import { GatewayContext } from '../gateway/useCommunityLive'
import { emitUserEventForTests } from '../gateway/userLive'
import { joinVoiceChannel } from '../home/joinVoice'
import { navigate } from '../router'
import { setBlockedForTests } from '../social/friendsStore'
import { Toaster } from '../ui/Toaster'
import { clearToastsForTests } from '../ui/toasts'
import { endCall, startCall } from './call'
import { ReadyKeeper } from './ReadyKeeper'
import { RingCards } from './RingCards'
import {
  beReady,
  callOverFrom,
  CARD_MS,
  forgetReady,
  readyNames,
  readyPeople,
  roomFor,
  takeCallOver,
  useMyReady,
} from './ready'

vi.mock('../router', () => ({ navigate: vi.fn() }))
vi.mock('../home/joinVoice', () => ({ joinVoiceChannel: vi.fn(() => Promise.resolve()) }))

const UNTIL = '2026-12-28T20:00:00.000Z'
const person = (id: string, name: string, over: Partial<OnlineMember> = {}): OnlineMember => ({
  id,
  display_name: name,
  voice_channel_id: null,
  avatar: null,
  status: 'online',
  status_text: null,
  status_expires_at: null,
  ready_until: UNTIL,
  ...over,
})

function gateway() {
  const log: string[] = []
  const now: { listener?: CommunityListener; answer?: ReadyAnswer } = {}
  const connect: ConnectCommunity = (id, listener) => {
    log.push(`open ${id}`)
    now.listener = listener
    return {
      setVoiceChannel: () => {},
      sayReady: (answer) => {
        log.push('say')
        now.answer = answer
      },
      endReady: (until) => log.push(`end ${until}`),
      close: () => log.push(`close ${id}`),
    }
  }
  return { connect, log, now }
}

function Mine() {
  const mine = useMyReady()
  return <output>{mine ? `${mine.communityName} ${mine.until ?? '?'}` : 'none'}</output>
}

function show() {
  const g = gateway()
  render(
    <GatewayContext.Provider value={g.connect}>
      <ReadyKeeper userId="u1" />
      <RingCards />
      <Toaster />
      <Mine />
    </GatewayContext.Provider>,
  )
  return g
}

const place = { communityId: 'c1', communityName: 'Ekip' }
const invite = {
  community_id: 'c1',
  community_name: 'Ekip',
  channel_id: 'v1',
  channel_name: 'General',
  from: { id: 'u2', display_name: 'Elif' },
}
const call = {
  kind: 'channel' as const,
  communityId: 'c2',
  communityName: 'Other',
  channel: { id: 'v9', name: 'Den', kind: 'voice' as const, capacity: 8 },
  join: { url: 'ws://x', token: 't', room: 'v9', identity: 'u1' },
  startedAt: 0,
}

describe('"I\'m here" (ADR 0178)', () => {
  beforeEach(() => {
    vi.mocked(navigate).mockClear()
    vi.mocked(joinVoiceChannel).mockClear()
  })
  afterEach(() => {
    act(() => {
      endCall()
      forgetReady()
      setBlockedForTests([])
      clearToastsForTests()
    })
    vi.useRealTimers()
  })

  it('is said on its own hold of the connection, and taken back with its time', () => {
    const { log, now } = show()
    act(() => beReady(place))
    expect(log).toEqual(['open c1', 'say'])
    act(() => now.answer!.said(UNTIL))
    expect(screen.getByText(`Ekip ${UNTIL}`)).toBeInTheDocument()

    // Another one ended: this one goes on. Then this one, on another device.
    act(() => emitUserEventForTests('ready_ended', { community_id: 'c1', until: 'older' }))
    expect(screen.getByText(`Ekip ${UNTIL}`)).toBeInTheDocument()
    act(() => emitUserEventForTests('ready_ended', { community_id: 'c1', until: UNTIL }))
    expect(screen.getByText('none')).toBeInTheDocument()
    expect(log).toEqual(['open c1', 'say', `end ${UNTIL}`, 'close c1'])
  })

  it('ends with any call, and in one community when said in another', () => {
    const { log } = show()
    act(() => beReady(place))
    act(() => beReady({ communityId: 'c2', communityName: 'Other' }))
    expect(log).toContain('close c1')
    expect(screen.getByText('Other ?')).toBeInTheDocument()
    act(() => startCall(call))
    expect(screen.getByText('none')).toBeInTheDocument()
  })

  it('refused: said so; its time over while away: quiet', () => {
    const { now } = show()
    act(() => beReady(place))
    act(() => now.answer!.refused('over'))
    expect(screen.getByText('none')).toBeInTheDocument()
    expect(screen.queryByText(/Could not say/)).toBeNull()
    act(() => beReady(place))
    act(() => now.answer!.refused('rate_limited'))
    expect(screen.getByText(/Could not say/)).toBeInTheDocument()
  })

  it('tells once when someone else comes, not who was there, nor who is blocked', () => {
    const { now } = show()
    act(() => setBlockedForTests(['u4']))
    act(() => beReady(place))
    const cem = person('u3', 'Cem')
    act(() => now.listener!.presence([person('u1', 'Me'), cem]))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    act(() => now.listener!.presence([cem, person('u4', 'Blocked')]))
    expect(screen.queryByRole('alertdialog')).toBeNull()

    act(() => now.listener!.presence([cem, person('u2', 'Elif')]))
    expect(
      screen.getByRole('alertdialog', { name: 'Elif is up for a talk too' }),
    ).toBeInTheDocument()
    // The connection comes back: the list fills again, nothing is new.
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    act(() => now.listener!.presence([]))
    act(() => now.listener!.presence([cem, person('u2', 'Elif')]))
    expect(screen.queryByRole('alertdialog')).toBeNull()

    // Said again later: new. No longer here: the card goes.
    act(() => now.listener!.presence([person('u2', 'Elif', { ready_until: '2026-12-28T21' })]))
    fireEvent.click(screen.getByRole('button', { name: 'Open the lobby' }))
    expect(navigate).toHaveBeenCalledWith('/c/c1')
    act(() => now.listener!.presence([person('u2', 'Elif', { ready_until: '2026-12-28T22' })]))
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    act(() => now.listener!.presence([]))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('a call to a room: Join joins and opens it; it goes when answered elsewhere', async () => {
    show()
    act(() => emitUserEventForTests('voice_invite', invite))
    act(() => emitUserEventForTests('voice_invite', invite))
    expect(screen.getAllByRole('alertdialog', { name: 'Elif calls you over' })).toHaveLength(1)
    expect(screen.getByText('General · Ekip')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Join' }))
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/c/c1/v1'))
    expect(joinVoiceChannel).toHaveBeenCalledWith('c1', 'v1')
    expect(screen.queryByRole('alertdialog')).toBeNull()

    act(() => emitUserEventForTests('voice_invite', invite))
    act(() => emitUserEventForTests('ready_ended', { community_id: 'c1', until: UNTIL }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('a call from a blocked person does not show; a card does not stay for ever', () => {
    vi.useFakeTimers()
    show()
    act(() => setBlockedForTests(['u2']))
    act(() => emitUserEventForTests('voice_invite', invite))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    act(() => setBlockedForTests([]))
    act(() => emitUserEventForTests('voice_invite', invite))
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(CARD_MS))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('the others are called once, from the room it was meant for', () => {
    callOverFrom('v9')
    act(() => startCall(call))
    expect(takeCallOver('v9')).toBe(true)
    expect(takeCallOver('v9')).toBe(false)
    act(endCall)
    // Another room was entered instead: nobody is called.
    callOverFrom('v1')
    act(() => startCall(call))
    act(endCall)
    expect(takeCallOver('v1')).toBe(false)
  })

  it('sorts by who waits longest, names them, and finds the room', () => {
    const people = [
      person('u3', 'Cem', { ready_until: '2026-12-28T20:30' }),
      person('u2', 'Elif', { ready_until: '2026-12-28T20:10' }),
      person('u1', 'Me'),
      person('u5', 'Can', { ready_until: null }),
    ]
    const waiting = readyPeople(people, 'u1')
    expect(waiting.map((p) => p.id)).toEqual(['u2', 'u3'])
    expect(readyNames(waiting)).toBe('Elif and Cem')
    expect(readyNames([...waiting, person('u6', 'Eda')])).toBe('Elif, Cem and 1 more')

    const room = (id: string, people: number, capacity = 2) => ({
      channel: { id, name: id, kind: 'voice' as const, capacity },
      people,
    })
    expect(roomFor([room('a', 1), room('b', 0)])?.channel.id).toBe('b')
    expect(roomFor([room('a', 2), room('b', 3, 8), room('c', 1)])?.channel.id).toBe('c')
    expect(roomFor([room('a', 2)])).toBeUndefined()
  })
})
