// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import { TextChannel } from './TextChannel'
import type { MessageApi } from './channel/messageApi'

const at = (daysAgo: number, hours: number, minutes = 0) => {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  d.setHours(hours, minutes, 0, 0)
  return d.toISOString()
}

const message = (id: string, inserted_at: string): Message => ({
  id,
  seq: Number(id.slice(1)),
  channel_id: 't1',
  text: `text ${id}`,
  author: { id: 'b', display_name: 'Bora' },
  inserted_at,
  reactions: [],
})

function setup(messages: Message[]) {
  const api = {
    list: vi.fn(() => Promise.resolve({ messages, has_more: false, read: null })),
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
      currentUserId="a"
      canDeleteAny={false}
      live={{ generation: 1, subscribe: () => () => undefined }}
    />,
  )
}

const row = (text: string) => screen.getByText(text).closest('li')!

describe('day lines (ADR 0093)', () => {
  it('a line with the day starts each calendar day, and a group does not cross it', async () => {
    setup([
      message('m1', at(9, 10)),
      message('m2', at(1, 23, 58)),
      message('m3', at(0, 0, 1)),
      message('m4', at(0, 0, 3)),
    ])
    await screen.findByText('text m4')
    const lines = [...document.querySelectorAll('li.day-divider')]
    expect(lines).toHaveLength(3)
    expect(lines[1]).toHaveTextContent(/^Yesterday · /)
    expect(lines[2]).toHaveTextContent(/^Today · /)
    // Three minutes apart, by the same person, but on two days: two headers.
    expect(row('text m3')).toHaveClass('grouped-start')
    expect(row('text m4')).not.toHaveClass('grouped-start')
    // The lines are not messages: the arrow keys pass over them.
    expect(lines[0]).not.toHaveAttribute('data-message-id')
  })

  it('the send button is quiet until there is something to send', async () => {
    setup([message('m1', at(0, 9))])
    const box = await screen.findByRole('textbox', { name: 'Message #general' })
    const send = screen.getByRole('button', { name: 'Send' })
    expect(send).toHaveClass('nothing-yet')
    fireEvent.change(box, { target: { value: '   ' } })
    expect(send).toHaveClass('nothing-yet')
    fireEvent.change(box, { target: { value: 'hi' } })
    expect(send).not.toHaveClass('nothing-yet')
  })
})
