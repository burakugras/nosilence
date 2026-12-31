// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConversationSummary } from '../api/conversations'
import { emitUserEventForTests } from '../gateway/userLive'
import { clearMyProfile, setMyProfile } from '../presence/myProfile'
import { refreshConversations } from '../social/conversationsStore'
import { CallLine } from '../social/CallLine'
import { setRepeaterForTests, resetSoundSettingsForTests } from '../sounds/sounds'
import { toggleDeafen, resetControlsForTests } from './callState'
import { endCall, startCall } from './call'
import {
  RING_EVERY_MS,
  RING_TIMES,
  resetConversationCalls,
  setCallsUser,
  useConversationCall,
  useRings,
} from './conversationCalls'
import { RingCards } from './RingCards'
import { HomeSidebar } from '../layout/HomeSidebar'
import { missedCallNotification } from '../notifications/notifications'
import { callDuration } from './callDuration'

vi.mock('../api/voice', async (original) => ({
  ...(await original<typeof import('../api/voice')>()),
  declineCall: vi.fn(() => Promise.resolve()),
  requestCallJoin: vi.fn(),
}))
vi.mock('../router', () => ({ navigate: vi.fn() }))

const group: ConversationSummary = {
  id: 'g1',
  kind: 'group',
  name: 'Weekend',
  owner_id: 'u2',
  members: [
    { id: 'u1', display_name: 'Burak', username: 'burak' },
    { id: 'u2', display_name: 'Elif', username: 'elif' },
    { id: 'u3', display_name: 'Cem', username: 'cem' },
  ],
  last_message_at: null,
  unread: 0,
}

const active = (over: object = {}) => ({
  conversation_id: 'g1',
  active: true,
  started_by: 'u2',
  started_at: '2026-12-22T10:00:00Z',
  answered: false,
  ringing: ['u1', 'u3'],
  people: [{ id: 'u2', muted: false, deafened: false, screen_sharing: false, watching: null }],
  ...over,
})

const join = { url: 'ws://x', token: 't', room: 'g1', identity: 'u1' }

describe('calls in conversations (ADR 0110)', () => {
  const played: string[] = []
  const stopped: string[] = []
  let laidOut: [number, number] | undefined
  beforeEach(async () => {
    // Emptied here, not after: the resets below stop a ring still sounding,
    // and that stop must not count in the next test (ADR 0147).
    played.length = 0
    stopped.length = 0
    setRepeaterForTests((name, _volume, every, times) => {
      played.push(name)
      laidOut = [every, times]
      return () => stopped.push(name)
    })
    setCallsUser('u1')
    setMyProfile({ id: 'u1', status: 'online' })
    await refreshConversations(() => Promise.resolve([group]))
  })
  afterEach(() => {
    resetControlsForTests()
    resetConversationCalls()
    resetSoundSettingsForTests()
    clearMyProfile()
    act(() => endCall())
    vi.useRealTimers()
  })

  it('follows the calls going on, and forgets one that ended', () => {
    let seen: unknown
    function Probe() {
      seen = useConversationCall('g1')
      return null
    }
    render(<Probe />)
    act(() => emitUserEventForTests('calls', { calls: [active()] }))
    expect(seen).toMatchObject({ started_by: 'u2', ringing: ['u1', 'u3'] })
    act(() => emitUserEventForTests('call_state', active({ ringing: [] })))
    expect(seen).toMatchObject({ ringing: [] })
    act(() => emitUserEventForTests('call_state', { conversation_id: 'g1', active: false }))
    expect(seen).toBeUndefined()
  })

  it('a ring sounds again and again until it ends; not while in that call already', () => {
    let rings: unknown[] = []
    function Probe() {
      rings = useRings()
      return null
    }
    render(<Probe />)
    act(() => emitUserEventForTests('call_ring', { conversation_id: 'g1', caller_id: 'u2' }))
    expect(rings).toHaveLength(1)
    // Laid out on the audio clock at once (ADR 0129), not with timers.
    expect(played).toEqual(['ring'])
    expect(laidOut).toEqual([RING_EVERY_MS, RING_TIMES])
    act(() => emitUserEventForTests('call_ring_end', { conversation_id: 'g1', missed: true }))
    expect(rings).toHaveLength(0)
    expect(stopped).toEqual(['ring'])

    act(() =>
      startCall({
        kind: 'conversation',
        conversationId: 'g1',
        name: 'Weekend',
        join,
        startedAt: 0,
      }),
    )
    act(() => emitUserEventForTests('call_ring', { conversation_id: 'g1', caller_id: 'u2' }))
    expect(rings).toHaveLength(0)
  })

  it('a call that no longer rings here takes its card away, though nothing said so (ADR 0201)', () => {
    render(<RingCards />)
    act(() => {
      emitUserEventForTests('call_state', active())
      emitUserEventForTests('call_ring', { conversation_id: 'g1', caller_id: 'u2' })
    })
    expect(screen.getByRole('button', { name: 'Accept' })).toBeInTheDocument()
    act(() => emitUserEventForTests('call_state', active({ ringing: [] })))
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull()
  })

  it('coming online while a call rings: its card shows (ADR 0111)', () => {
    render(<RingCards />)
    act(() => emitUserEventForTests('calls', { calls: [active()] }))
    expect(screen.getByRole('alertdialog', { name: 'Call from Elif' })).toBeTruthy()
    expect(played).toEqual(['ring'])
    act(() => emitUserEventForTests('calls', { calls: [active({ ringing: ['u3'] })] }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('do not disturb: the card shows, without a sound', () => {
    setMyProfile({ id: 'u1', status: 'dnd' })
    render(<RingCards />)
    act(() => emitUserEventForTests('call_ring', { conversation_id: 'g1', caller_id: 'u2' }))
    expect(screen.getByRole('alertdialog', { name: 'Call from Elif' })).toBeTruthy()
    expect(played).toEqual([])
  })

  it('the card names the caller and the group; declining takes it away and tells the server', async () => {
    const { declineCall } = await import('../api/voice')
    render(<RingCards />)
    act(() => emitUserEventForTests('call_ring', { conversation_id: 'g1', caller_id: 'u2' }))
    const card = screen.getByRole('alertdialog', { name: 'Call from Elif' })
    expect(card.textContent).toContain('Elif')
    expect(card.textContent).toContain('Weekend')
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }))
    expect(declineCall).toHaveBeenCalledWith('g1')
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('accepting joins the call and opens its conversation', async () => {
    const { requestCallJoin } = await import('../api/voice')
    const { navigate } = await import('../router')
    vi.mocked(requestCallJoin).mockResolvedValue({ ...join, started: false, call: active() })
    render(<RingCards />)
    act(() => emitUserEventForTests('call_ring', { conversation_id: 'g1', caller_id: 'u2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))
    expect(requestCallJoin).toHaveBeenCalledWith('g1')
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/messages/g1'))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('a call going on shows in the conversation list, with its count (ADR 0111)', () => {
    render(<HomeSidebar path="/" currentUserId="u1" />)
    expect(screen.getByRole('link', { name: 'Weekend' })).toBeTruthy()
    act(() =>
      emitUserEventForTests(
        'call_state',
        active({
          people: [
            { id: 'u2', muted: false, deafened: false, screen_sharing: false, watching: null },
            { id: 'u3', muted: false, deafened: false, screen_sharing: false, watching: null },
          ],
        }),
      ),
    )
    const row = screen.getByRole('link', { name: 'Weekend. 2 people in the call' })
    expect(row.querySelector('.call-mark')?.textContent).toBe('2')
    act(() => emitUserEventForTests('call_state', { conversation_id: 'g1', active: false }))
    expect(screen.getByRole('link', { name: 'Weekend' }).querySelector('.call-mark')).toBeNull()
  })

  it('the group card says it is a group call (ADR 0111)', () => {
    render(<RingCards />)
    act(() => emitUserEventForTests('call_ring', { conversation_id: 'g1', caller_id: 'u2' }))
    const card = screen.getByRole('alertdialog', { name: 'Call from Elif' })
    expect(card.textContent).toContain('Calling in Weekend')
    expect(card.querySelector('.ring-group-mark')).toBeTruthy()
  })

  it('a missed call notifies in the background; an answered one does not', () => {
    const settings = { enabled: true, preview: true } as Parameters<
      typeof missedCallNotification
    >[1]
    const author = { id: 'u2', display_name: 'Elif' }
    const line = (missed: boolean) => ({
      conversation_id: 'g1',
      text: '',
      author,
      call: { duration_s: missed ? 0 : 90, missed },
    })
    expect(missedCallNotification(line(true), settings, false)).toEqual({
      title: 'Missed call',
      body: 'Missed call from Elif',
    })
    expect(missedCallNotification(line(false), settings, false)).toBeNull()
    expect(missedCallNotification(line(true), settings, true)).toBeNull()
    // Declined by the user (ADR 0130): nothing to tell them.
    const declined = { ...line(true), call: { duration_s: 0, missed: true, declined: true } }
    expect(missedCallNotification(declined, settings, false)).toBeNull()
  })

  it("a call's line: who started it and how long, or that it was missed", () => {
    let missedLook = false
    const line = (
      author: string,
      call: { duration_s: number; missed: boolean; declined?: boolean },
    ) => {
      const author_ = group.members.find((m) => m.id === author)!
      const { container, unmount } = render(
        <ul>
          <CallLine
            message={{
              id: 'm',
              seq: 1,
              channel_id: 'g1',
              text: '',
              author: author_,
              inserted_at: '2026-12-22T10:00:00Z',
              call,
            }}
            currentUserId="u1"
          />
        </ul>,
      )
      const text = container.textContent
      missedLook = !!container.querySelector('.call-line.missed')
      unmount()
      return text
    }
    expect(line('u2', { duration_s: 754, missed: false })).toContain(
      'Elif started a call · 13 minutes',
    )
    expect(line('u1', { duration_s: 30, missed: false })).toContain(
      'You started a call · under a minute',
    )
    expect(line('u2', { duration_s: 0, missed: true })).toContain('Missed call from Elif')
    expect(missedLook).toBe(true)
    expect(line('u1', { duration_s: 0, missed: true })).toContain('Nobody answered your call')
    // The user declined it (ADR 0130): said so, and not red.
    expect(line('u2', { duration_s: 0, missed: true, declined: true })).toContain(
      "You declined Elif's call",
    )
    expect(missedLook).toBe(false)
    expect(callDuration(3_900)).toBe('1 h 5 min')
    expect(callDuration(60)).toBe('1 minute')
  })

  it('deafened while it rings: the sound stops, the card stays', () => {
    let rings: unknown[] = []
    function Probe() {
      rings = useRings()
      return null
    }
    render(<Probe />)
    act(() => emitUserEventForTests('call_ring', { conversation_id: 'g1', caller_id: 'u2' }))
    act(() => toggleDeafen())
    expect(stopped).toEqual(['ring'])
    expect(rings).toHaveLength(1)
  })
})
