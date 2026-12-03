// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TextChannel } from './TextChannel'

const sent: string[] = []
const answers: (() => void)[] = []

vi.mock('../api/messages', () => ({
  listMessages: () => Promise.resolve({ messages: [], has_more: false, read: null }),
  markRead: () => Promise.resolve(),
  reactToMessage: () => Promise.resolve(),
  listReactors: () => Promise.resolve({ names: [], total: 0 }),
  listPollVoters: () => Promise.resolve({ names: [], total: 0 }),
  votePoll: () => Promise.resolve(),
  endPoll: () => Promise.resolve(),
  listPins: () => Promise.resolve([]),
  pinMessage: () => Promise.resolve(),
  // Each send waits until the test answers it.
  sendMessage: (_channel: string, text: string) => {
    sent.push(text)
    return new Promise((resolve) =>
      answers.push(() =>
        resolve({
          id: `m${sent.length}`,
          channel_id: 't1',
          text,
          seq: sent.length,
          inserted_at: new Date().toISOString(),
          author: { id: 'u1', display_name: 'Me' },
        }),
      ),
    )
  },
  deleteMessage: () => Promise.resolve(),
  editMessage: () => Promise.reject(new Error('not used here')),
}))

describe('TextChannel sending quickly', () => {
  it('a second message while the first is on its way: kept, and sent after it', async () => {
    const live = { generation: 1, subscribe: () => () => {} }
    render(
      <TextChannel
        channel={{ id: 't1', name: 'general' }}
        currentUserId="u1"
        canDeleteAny={false}
        live={live}
      />,
    )
    await screen.findByText(/No messages yet/)
    const box = screen.getByRole('textbox', { name: 'Message #general' })

    fireEvent.change(box, { target: { value: 'first' } })
    await act(async () => fireEvent.keyDown(box, { key: 'Enter' }))
    fireEvent.change(box, { target: { value: 'second' } })
    await act(async () => fireEvent.keyDown(box, { key: 'Enter' }))
    // One at a time.
    expect(sent).toEqual(['first'])

    // The first arrives: what was typed since stays in the box.
    await act(async () => answers[0]())
    expect(box).toHaveValue('second')
    expect(sent).toEqual(['first', 'second'])

    await act(async () => answers[1]())
    expect(box).toHaveValue('')
    const items = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(items.findIndex((t) => t?.includes('first'))).toBeLessThan(
      items.findIndex((t) => t?.includes('second')),
    )
  })
})
