// SPDX-License-Identifier: AGPL-3.0-only
import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import { forgetConnection, noteOnline } from '../gateway/connection'
import { TextChannel } from './TextChannel'

const answers: ('fail' | Message[])[] = []

vi.mock('../api/messages', async (original) => ({
  ...(await original<typeof import('../api/messages')>()),
  // Each load takes the next answer: a failure (offline) or a page.
  listMessages: () => {
    const next = answers.shift() ?? []
    return next === 'fail'
      ? Promise.reject(new Error('offline'))
      : Promise.resolve({ messages: next, has_more: false, read: null })
  },
  markRead: () => Promise.resolve(),
  listPins: () => Promise.resolve([]),
}))

afterEach(() => act(() => forgetConnection()))

const message: Message = {
  id: 'm1',
  channel_id: 't1',
  text: 'hello again',
  seq: 1,
  inserted_at: '2026-12-15T10:00:00Z',
  author: { id: 'u2', display_name: 'Other' },
}

describe('TextChannel back online (ADR 0102)', () => {
  it('asks again for the page that failed while offline', async () => {
    answers.push('fail', [message])
    act(() => noteOnline(false))
    render(
      <TextChannel
        channel={{ id: 't1', name: 'general' }}
        currentUserId="u1"
        canDeleteAny={false}
        live={{ generation: 1, subscribe: () => () => {} }}
      />,
    )
    expect(await screen.findByText('Could not load messages.')).toBeInTheDocument()

    await act(async () => noteOnline(true))
    expect(await screen.findByText('hello again')).toBeInTheDocument()
    expect(screen.queryByText('Could not load messages.')).toBeNull()
  })
})
