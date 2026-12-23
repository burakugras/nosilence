// SPDX-License-Identifier: AGPL-3.0-only
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { desktopInviteLink, inviteToken } from '../communities/inviteLink'
import { reactorsText } from '../communities/reactions'
import type { MessageNotice } from '../gateway/types'
import { emitUserEventForTests } from '../gateway/userLive'
import {
  applyFriendEvent,
  resetFriendsPresenceForTests,
  useFriendsPresence,
} from '../presence/friendsPresence'
import {
  channelLevel,
  communityLevel,
  conversationLevel,
  levelNote,
  notifies,
  setLevelsForTests,
} from './levels'
import { setBlockedForTests } from '../social/friendsStore'
import { resetNotificationSettingsForTests, startMessageNotifications } from './notifications'

const notice: MessageNotice = {
  message_id: 'm1',
  community_id: 'c1',
  community_name: 'Ekip',
  channel_id: 't1',
  channel_name: 'general',
  author_name: 'Ayşe',
  text: 'hi',
  mentioned: false,
}

describe('notification levels (ADR 0018)', () => {
  afterEach(() => {
    setLevelsForTests([])
    resetNotificationSettingsForTests()
    vi.restoreAllMocks()
  })

  it("a channel's own level, else its community's, else all", () => {
    expect(channelLevel('c1', 't1')).toBe('all')
    setLevelsForTests([{ type: 'community', id: 'c1', level: 'none', until: null }])
    expect(channelLevel('c1', 't1')).toBe('none')
    setLevelsForTests([
      { type: 'community', id: 'c1', level: 'none', until: null },
      { type: 'channel', id: 't1', level: 'mentions', until: null },
    ])
    expect(channelLevel('c1', 't1')).toBe('mentions')
    expect(channelLevel('c1', 't2')).toBe('none')
  })

  it("a setting's note: its level, and its end while it lasts (ADR 0115)", () => {
    expect(levelNote({ level: 'mentions', until: null })).toBe('Only mentions')
    const soon = new Date()
    soon.setHours(23, 5, 0, 0)
    expect(levelNote({ level: 'none', until: soon.toISOString() })).toMatch(
      /^Nothing, until (23:05|11:05\sPM)$/,
    )
    const later = new Date(soon.getTime() + 3 * 86_400_000)
    // Another day: the day too, not only the time.
    expect(levelNote({ level: 'none', until: later.toISOString() })).toMatch(
      /, until .+, (23:05|11:05)/,
    )
  })

  it('a level with an end stops applying', () => {
    const past = new Date(Date.now() - 1000).toISOString()
    setLevelsForTests([
      { type: 'community', id: 'c1', level: 'none', until: past },
      { type: 'conversation', id: 'd1', level: 'mentions', until: null },
    ])
    expect(communityLevel('c1')).toBe('all')
    expect(conversationLevel('d1')).toBe('mentions')
  })

  it('what notifies at each level', () => {
    expect(notifies('all', false)).toBe(true)
    expect(notifies('mentions', false)).toBe(false)
    expect(notifies('mentions', true)).toBe(true)
    expect(notifies('none', true)).toBe(false)
  })

  it('notifications follow the levels and do not disturb; a click opens the channel', async () => {
    // The text is opened on the device first (ADR 0030), so a notice shows a moment later.
    const settle = () => new Promise((r) => setTimeout(r, 0))
    // The app is in the background.
    vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    const show = vi.fn(() => Promise.resolve())
    let dnd = false
    const stop = startMessageNotifications('me', () => dnd, show)

    emitUserEventForTests('notify', notice)
    await settle()
    expect(show).toHaveBeenCalledTimes(1)

    setLevelsForTests([{ type: 'channel', id: 't1', level: 'mentions', until: null }])
    emitUserEventForTests('notify', notice)
    await settle()
    expect(show).toHaveBeenCalledTimes(1)
    emitUserEventForTests('notify', { ...notice, mentioned: true })
    await settle()
    expect(show).toHaveBeenCalledTimes(2)

    dnd = true
    emitUserEventForTests('notify', { ...notice, mentioned: true })
    await settle()
    expect(show).toHaveBeenCalledTimes(2)

    dnd = false
    setLevelsForTests([{ type: 'conversation', id: 'd1', level: 'none', until: null }])
    const dm = { conversation_id: 'd1', text: 'x', author: { id: 'a', display_name: 'A' } }
    emitUserEventForTests('dm_created', dm)
    await settle()
    expect(show).toHaveBeenCalledTimes(2)
    emitUserEventForTests('dm_created', { ...dm, conversation_id: 'd2' })
    await settle()
    expect(show).toHaveBeenCalledTimes(3)
    // The user's own message never notifies.
    emitUserEventForTests('dm_created', { ...dm, author: { id: 'me', display_name: 'Me' } })
    await settle()
    expect(show).toHaveBeenCalledTimes(3)
    stop()
  })

  it('a friend request notifies like a direct message; a click opens Friends', () => {
    const show = vi.fn((_title: string, _body: string, onClick?: () => void) => {
      onClick?.()
      return Promise.resolve()
    })
    const stop = startMessageNotifications('me', () => false, show)
    const request = { from: { id: 'u3', display_name: 'Cem', username: 'cem' } }

    // In front: the badges are enough.
    const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    emitUserEventForTests('friend_requested', request)
    expect(show).not.toHaveBeenCalled()

    focus.mockReturnValue(false)
    window.history.pushState({}, '', '/c/x/y')
    emitUserEventForTests('friend_requested', request)
    expect(show).toHaveBeenCalledWith('Cem sent you a friend request', '@cem', expect.any(Function))
    expect(window.location.pathname).toBe('/')

    // Someone the user blocked cannot ask, but a late event stays quiet too.
    setBlockedForTests(['u3'])
    emitUserEventForTests('friend_requested', request)
    expect(show).toHaveBeenCalledTimes(1)
    setBlockedForTests([])
    stop()
  })
})

describe('friends, reactions, desktop links', () => {
  afterEach(resetFriendsPresenceForTests)

  it("friends' status from the user's topic", () => {
    const { result } = renderHook(() => useFriendsPresence())
    act(() =>
      applyFriendEvent('friends_presence', {
        presence: { a: [{ status: 'online', idle: true, avatar: null }] },
      }),
    )
    expect(result.current.get('a')?.status).toBe('idle')
    act(() => applyFriendEvent('friend_presence', { user_id: 'b', metas: [{ status: 'dnd' }] }))
    act(() => applyFriendEvent('friend_presence', { user_id: 'a', metas: [] }))
    expect([...result.current.keys()]).toEqual(['b'])
    expect(result.current.get('b')?.status).toBe('dnd')
  })

  it('who reacted, in a short sentence', () => {
    expect(reactorsText({ names: ['Ayşe'], total: 1 })).toBe('Ayşe')
    expect(reactorsText({ names: ['Ayşe', 'Cem'], total: 2 })).toBe('Ayşe and Cem')
    expect(reactorsText({ names: ['A', 'B', 'C', 'D'], total: 4 })).toBe('A, B, C and 1 other')
    expect(reactorsText({ names: ['A', 'B', 'C'], total: 25 })).toBe('A, B, C and 22 others')
  })

  it('nosilence:// invite links', () => {
    const code = 'abcdefghijklmnop_-12'
    expect(inviteToken(desktopInviteLink(code))).toBe(code)
    expect(inviteToken(`nosilence://invite/${code}`)).toBe(code)
    expect(inviteToken(`nosilence://settings/${code}`)).toBeUndefined()
    expect(inviteToken('nosilence://invite/short')).toBeUndefined()
    expect(inviteToken(`nosilence://invite/${code}/../x`)).toBeUndefined()
  })
})
