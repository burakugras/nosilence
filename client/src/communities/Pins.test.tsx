// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import { PINNED_ROTATE_MS } from './PinsPanel'
import { TextChannel } from './TextChannel'
import type { MessageApi } from './channel/messageApi'

const message = (over: Partial<Message> = {}): Message => ({
  id: 'm1',
  seq: 1,
  channel_id: 't1',
  text: 'The rules are in the wiki',
  author: { id: 'c', display_name: 'Cem', avatar: null },
  inserted_at: '2026-11-29T10:00:00Z',
  ...over,
})

function setup(canPin: boolean, pinned: Message[] = []) {
  const api = {
    list: vi.fn(() => Promise.resolve({ messages: [message()], has_more: false, read: null })),
    send: vi.fn(),
    edit: vi.fn(),
    remove: vi.fn(),
    markRead: vi.fn(() => Promise.resolve()),
    react: vi.fn(),
    reactors: vi.fn(),
    pins: vi.fn(() => Promise.resolve(pinned)),
    pin: vi.fn(() => Promise.resolve()),
  }
  render(
    <TextChannel
      channel={{ id: 't1', name: 'general' }}
      api={api as unknown as MessageApi}
      currentUserId="me"
      canDeleteAny={false}
      live={{ generation: 1, subscribe: () => () => {} }}
      canPin={canPin}
    />,
  )
  return api
}

describe('pinned messages (ADR 0023)', () => {
  it('those who may pin, pin and unpin from the message', async () => {
    const api = setup(true)
    fireEvent.click(await screen.findByRole('button', { name: 'Pin message' }))
    await waitFor(() => expect(api.pin).toHaveBeenCalledWith('m1', true))
    fireEvent.click(await screen.findByRole('button', { name: 'Unpin message' }))
    await waitFor(() => expect(api.pin).toHaveBeenCalledWith('m1', false))
  })

  it('others see no pin button', async () => {
    setup(false)
    await screen.findByText('The rules are in the wiki')
    expect(screen.queryByRole('button', { name: 'Pin message' })).toBeNull()
  })

  it('the header button lists the pinned messages', async () => {
    const api = setup(false, [message({ pinned: true })])
    fireEvent.click(await screen.findByRole('button', { name: 'Pinned messages' }))
    const panel = await screen.findByRole('dialog', { name: 'Pinned messages' })
    await within(panel).findByText('The rules are in the wiki')
    expect(api.pins).toHaveBeenCalledWith('t1')
    expect(within(panel).queryByRole('button', { name: /^Unpin/ })).toBeNull()
  })

  it('says when nothing is pinned', async () => {
    setup(true)
    fireEvent.click(await screen.findByRole('button', { name: 'Pinned messages' }))
    expect(await screen.findByText('No pinned messages yet.')).toBeTruthy()
  })

  it('keeps the pinned messages in a bar above the list, one at a time', async () => {
    setup(false, [
      message({ id: 'p2', text: 'Second pin', pinned: true }),
      message({ id: 'm1', pinned: true }),
    ])
    const first = await screen.findByRole('button', {
      name: /^Pinned message 1 of 2, Cem: Second pin/,
    })
    expect(screen.getByText('1/2')).toBeTruthy()
    fireEvent.click(first)
    expect(await screen.findByRole('button', { name: /^Pinned message 2 of 2/ })).toBeTruthy()
  })

  it('shows no bar without pins', async () => {
    setup(true)
    await screen.findByText('The rules are in the wiki')
    expect(screen.queryByRole('button', { name: /^Pinned message \d/ })).toBeNull()
  })

  it('marks a pinned message in the list', async () => {
    const api = setup(true)
    await screen.findByText('The rules are in the wiki')
    expect(screen.queryByRole('img', { name: 'Pinned' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Pin message' }))
    await waitFor(() => expect(api.pin).toHaveBeenCalled())
    expect(await screen.findByRole('img', { name: 'Pinned' })).toBeTruthy()
  })

  it('the bar moves on by itself every few seconds, not while held', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    setup(false, [
      message({ id: 'p2', text: 'Second pin', pinned: true }),
      message({ id: 'm1', pinned: true }),
    ])
    await screen.findByRole('button', { name: /^Pinned message 1 of 2/ })
    act(() => vi.advanceTimersByTime(PINNED_ROTATE_MS + 10))
    expect(screen.getByRole('button', { name: /^Pinned message 2 of 2/ })).toBeTruthy()
    fireEvent.mouseEnter(document.querySelector('.pinned-bar')!)
    act(() => vi.advanceTimersByTime(PINNED_ROTATE_MS * 3))
    expect(screen.getByRole('button', { name: /^Pinned message 2 of 2/ })).toBeTruthy()
    vi.useRealTimers()
  })
})
