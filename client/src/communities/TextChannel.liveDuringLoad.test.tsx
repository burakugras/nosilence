// SPDX-License-Identifier: AGPL-3.0-only
import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { LiveEvent } from '../gateway/types'
import type { Message } from '../api/messages'
import { TextChannel } from './TextChannel'

const pages: ((messages: Message[]) => void)[] = []

vi.mock('../api/messages', () => ({
  // Each load waits until the test answers it.
  listMessages: () =>
    new Promise((resolve) =>
      pages.push((messages) => resolve({ messages, has_more: false, read: null })),
    ),
  markRead: () => Promise.resolve(),
  reactToMessage: () => Promise.resolve(),
  listReactors: () => Promise.resolve({ names: [], total: 0 }),
  listPollVoters: () => Promise.resolve({ names: [], total: 0 }),
  votePoll: () => Promise.resolve(),
  endPoll: () => Promise.resolve(),
  listPins: () => Promise.resolve([]),
  pinMessage: () => Promise.resolve(),
  sendMessage: () => Promise.reject(new Error('not used here')),
  deleteMessage: () => Promise.resolve(),
  editMessage: () => Promise.reject(new Error('not used here')),
}))

const message = (n: number, text: string): Message => ({
  id: `m${n}`,
  channel_id: 't1',
  text,
  seq: n,
  inserted_at: new Date(Date.UTC(2026, 11, 2, 10, 0, n)).toISOString(),
  author: { id: 'u2', display_name: 'Other' },
})

function setup(generation: number) {
  let handler: (e: LiveEvent) => void = () => {}
  const live = {
    generation,
    subscribe: (h: (e: LiveEvent) => void) => {
      handler = h
      return () => {}
    },
  }
  const view = (
    <TextChannel
      channel={{ id: 't1', name: 'general' }}
      currentUserId="u1"
      canDeleteAny={false}
      live={live}
    />
  )
  const r = render(view)
  return {
    send: (e: LiveEvent) => act(() => handler(e)),
    reconnect: () =>
      r.rerender(
        <TextChannel
          channel={{ id: 't1', name: 'general' }}
          currentUserId="u1"
          canDeleteAny={false}
          live={{ ...live, generation: generation + 1 }}
        />,
      ),
  }
}

const texts = () => screen.queryAllByRole('listitem').map((li) => li.textContent ?? '')

describe('TextChannel: a live message while the page is on its way', () => {
  it('on opening: kept, though the page was read before it was stored', async () => {
    pages.length = 0
    const { send } = setup(1)
    send({ type: 'message_created', message: message(2, 'arrived live') })
    await act(async () => pages[0]([message(1, 'from the page')]))
    expect(texts().some((t) => t.includes('from the page'))).toBe(true)
    expect(texts().some((t) => t.includes('arrived live'))).toBe(true)
  })

  it('after a reconnect: kept too; one deleted meanwhile stays gone', async () => {
    pages.length = 0
    const { send, reconnect } = setup(1)
    await act(async () => pages[0]([message(1, 'first')]))
    reconnect()
    send({ type: 'message_created', message: message(2, 'second, live') })
    send({ type: 'message_created', message: message(3, 'third, live') })
    send({ type: 'message_deleted', id: 'm3', channel_id: 't1' })
    // The page was read before the second was stored.
    await act(async () => pages[1]([message(1, 'first')]))
    expect(texts().some((t) => t.includes('second, live'))).toBe(true)
    expect(texts().some((t) => t.includes('third, live'))).toBe(false)
  })
})
