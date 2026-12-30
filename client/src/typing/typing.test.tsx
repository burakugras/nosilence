// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import { TextChannel } from '../communities/TextChannel'
import type { MessageApi } from '../communities/channel/messageApi'
import type { LiveEvent } from '../gateway/types'
import { setBlockedForTests } from '../social/friendsStore'
import { setShowTyping } from './typingSetting'
import {
  TYPING_SHOW_MS,
  noteTyping,
  resetTypingForTests,
  typingSignal,
  typingText,
} from './typingStore'

afterEach(() => {
  vi.useRealTimers()
  resetTypingForTests()
  setBlockedForTests([])
  setShowTyping(true)
})

describe('typingText', () => {
  it('names one, two, three, then several', () => {
    expect(typingText([])).toBeNull()
    expect(typingText(['Ayşe'])).toBe('Ayşe is typing…')
    expect(typingText(['Ayşe', 'Cem'])).toBe('Ayşe and Cem are typing…')
    expect(typingText(['A', 'B', 'C'])).toBe('A, B and C are typing…')
    expect(typingText(['A', 'B', 'C', 'D'])).toBe('Several people are typing…')
  })
})

describe('typingSignal', () => {
  it('sends at most every 1.5 s, again right after a reset, never when not allowed', () => {
    let now = 0
    let allowed = true
    const send = vi.fn()
    const s = typingSignal(
      () => allowed,
      () => now,
    )
    s.typed(send)
    now = 1000
    s.typed(send)
    expect(send).toHaveBeenCalledTimes(1)
    now = 1600
    s.typed(send)
    expect(send).toHaveBeenCalledTimes(2)
    s.reset()
    s.typed(send)
    expect(send).toHaveBeenCalledTimes(3)
    allowed = false
    now = 10_000
    s.typed(send)
    expect(send).toHaveBeenCalledTimes(3)
  })
})

function setup(onTyping = vi.fn()) {
  const handlers = new Set<(e: LiveEvent) => void>()
  const api = {
    list: vi.fn(() => Promise.resolve({ messages: [], has_more: false, read: null })),
    send: vi.fn(),
    edit: vi.fn(),
    remove: vi.fn(),
    markRead: vi.fn(() => Promise.resolve()),
    pins: vi.fn(() => Promise.resolve([])),
    react: vi.fn(),
  } as unknown as MessageApi
  render(
    <TextChannel
      channel={{ id: 't1', name: 'general' }}
      api={api}
      currentUserId="me"
      canDeleteAny={false}
      live={{
        generation: 1,
        subscribe: (h) => {
          handlers.add(h)
          return () => handlers.delete(h)
        },
      }}
      onTyping={onTyping}
    />,
  )
  const emit = (e: LiveEvent) => act(() => handlers.forEach((h) => h(e)))
  return { emit, onTyping }
}

const typing = (user_id: string, display_name: string): LiveEvent => ({
  type: 'typing',
  channel_id: 't1',
  user_id,
  display_name,
})

describe('the typing indicator (ADR 0022)', () => {
  it('shows who types, for three seconds after the last signal', () => {
    vi.useFakeTimers()
    const { emit } = setup()
    emit(typing('c', 'Cem'))
    expect(screen.getByText('Cem is typing…')).toBeTruthy()
    emit(typing('a', 'Ayşe'))
    expect(screen.getByText('Cem and Ayşe are typing…')).toBeTruthy()
    act(() => vi.advanceTimersByTime(TYPING_SHOW_MS + 1))
    expect(screen.queryByText(/typing…/)).toBeNull()
  })

  it('ends as soon as their message arrives', () => {
    const { emit } = setup()
    emit(typing('c', 'Cem'))
    emit({
      type: 'message_created',
      message: {
        id: 'm1',
        seq: 1,
        channel_id: 't1',
        text: 'hello',
        author: { id: 'c', display_name: 'Cem' },
        inserted_at: '2026-11-29T10:00:00Z',
      } as Message,
    })
    expect(screen.queryByText(/typing…/)).toBeNull()
  })

  it('leaves out the user themself and people they blocked', () => {
    setBlockedForTests(['b'])
    const { emit } = setup()
    emit(typing('me', 'Me'))
    emit(typing('b', 'Blocked'))
    expect(screen.queryByText(/typing…/)).toBeNull()
    act(() => noteTyping('t2', 'c', 'Cem'))
    expect(screen.queryByText(/typing…/)).toBeNull()
  })

  it('signals while the user types, at most every 1.5 s', () => {
    const { onTyping } = setup()
    const box = screen.getByRole('textbox')
    fireEvent.change(box, { target: { value: 'h' } })
    fireEvent.change(box, { target: { value: 'he' } })
    expect(onTyping).toHaveBeenCalledTimes(1)
  })

  it('sends nothing when the setting is off', () => {
    setShowTyping(false)
    const { onTyping } = setup()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'h' } })
    expect(onTyping).not.toHaveBeenCalled()
  })
})
