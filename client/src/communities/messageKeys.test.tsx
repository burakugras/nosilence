// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import { keepTabStop, setTabStop } from './messageKeys'
import { TextChannel } from './TextChannel'
import type { MessageApi } from './channel/messageApi'

const message = (id: string, text: string, author: string): Message =>
  ({
    id,
    channel_id: 't1',
    text,
    seq: Number(id.slice(1)),
    author: { id: author, display_name: author },
    inserted_at: new Date().toISOString(),
  }) as Message

function api(messages: Message[]): MessageApi {
  const ok = () => Promise.resolve()
  return {
    list: () => Promise.resolve({ messages, has_more: false, read: null }),
    send: vi.fn(),
    edit: vi.fn(),
    remove: ok,
    markRead: ok,
    react: ok,
    reactors: () => Promise.resolve({ names: [], total: 0 }),
    vote: ok,
    endPoll: ok,
    pollVoters: () => Promise.resolve({ names: [], total: 0 }),
    pins: () => Promise.resolve([]),
    pin: ok,
  } as unknown as MessageApi
}

const live = { generation: 1, subscribe: () => () => {} }

async function channel() {
  render(
    <TextChannel
      channel={{ id: 't1', name: 'general' }}
      api={api([
        message('m1', 'mine', 'u1'),
        message('m2', 'theirs', 'u2'),
        message('m3', 'newest', 'u2'),
      ])}
      currentUserId="u1"
      canDeleteAny={false}
      live={live}
    />,
  )
  await screen.findByText('newest')
  const list = screen.getByRole('list', { name: 'Messages' })
  const row = (text: string) => screen.getByText(text).closest('li') as HTMLElement
  const box = screen.getByRole('textbox', { name: 'Message #general' })
  return { list, row, box }
}

describe('moving through messages with the keyboard (ADR 0086)', () => {
  it('the list is one stop for Tab: the newest message', async () => {
    const { list, row } = await channel()
    const stops = list.querySelectorAll('li[data-message-id][tabindex="0"]')
    expect(stops).toHaveLength(1)
    expect(stops[0]).toBe(row('newest'))
    expect(list).toHaveAccessibleDescription(/R replies/)
  })

  it('arrows, Home and End move between messages, and the stop follows', async () => {
    const { list, row } = await channel()
    act(() => row('newest').focus())
    fireEvent.keyDown(row('newest'), { key: 'ArrowUp' })
    expect(document.activeElement).toBe(row('theirs'))
    fireEvent.keyDown(row('theirs'), { key: 'Home' })
    expect(document.activeElement).toBe(row('mine'))
    // Already at the top: Up stays.
    fireEvent.keyDown(row('mine'), { key: 'ArrowUp' })
    expect(document.activeElement).toBe(row('mine'))
    fireEvent.keyDown(row('mine'), { key: 'End' })
    expect(document.activeElement).toBe(row('newest'))
    fireEvent.keyDown(row('newest'), { key: 'ArrowUp' })
    expect(list.querySelectorAll('[tabindex="0"]')).toHaveLength(1)
    expect(row('theirs')).toHaveAttribute('tabindex', '0')
  })

  it('R answers the message, E edits only one of mine', async () => {
    const { row, box } = await channel()
    act(() => row('theirs').focus())
    fireEvent.keyDown(row('theirs'), { key: 'e' })
    expect(screen.queryByRole('textbox', { name: 'Edit message' })).toBeNull()
    fireEvent.keyDown(row('theirs'), { key: 'r' })
    expect(screen.getByText('Replying to')).toBeInTheDocument()
    await waitFor(() => expect(document.activeElement).toBe(box))

    act(() => row('mine').focus())
    fireEvent.keyDown(row('mine'), { key: 'E' })
    expect(screen.getByRole('textbox', { name: 'Edit message' })).toHaveValue('mine')
  })

  it("Enter reaches the message's tools, ←/→ move along them, Escape comes back", async () => {
    const { row } = await channel()
    const theirs = row('theirs')
    act(() => theirs.focus())
    fireEvent.keyDown(theirs, { key: 'Enter' })
    const reply = within(theirs).getByRole('button', { name: 'Reply' })
    expect(document.activeElement).toBe(reply)
    fireEvent.keyDown(reply, { key: 'ArrowRight' })
    expect(document.activeElement).not.toBe(reply)
    expect(theirs.querySelector('.message-actions')).toContainElement(
      document.activeElement as HTMLElement,
    )
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' })
    expect(document.activeElement).toBe(theirs)
  })

  it('Escape and Tab go on to the message box; typing on a message writes', async () => {
    const { row, box } = await channel()
    act(() => row('theirs').focus())
    fireEvent.keyDown(row('theirs'), { key: 'Escape' })
    expect(document.activeElement).toBe(box)

    act(() => row('theirs').focus())
    fireEvent.keyDown(row('theirs'), { key: 'Tab' })
    expect(document.activeElement).toBe(box)

    act(() => row('theirs').focus())
    fireEvent.keyDown(row('theirs'), { key: 'h' })
    expect(document.activeElement).toBe(box)
  })
})

describe('the Tab stop as messages come', () => {
  const list = () => {
    const ol = document.createElement('ol')
    ol.innerHTML = '<li data-message-id="a"></li><li data-message-id="b"></li>'
    return ol
  }
  const add = (ol: HTMLElement, id: string) =>
    ol.insertAdjacentHTML('beforeend', `<li data-message-id="${id}"></li>`)
  const stop = (ol: HTMLElement) =>
    ol.querySelector<HTMLElement>('[tabindex="0"]')?.dataset.messageId

  it('follows the newest until the reader picks one', () => {
    const ol = list()
    keepTabStop(ol)
    expect(stop(ol)).toBe('b')
    add(ol, 'c')
    keepTabStop(ol)
    expect(stop(ol)).toBe('c')

    setTabStop(ol, ol.querySelector<HTMLElement>('[data-message-id="a"]')!)
    add(ol, 'd')
    keepTabStop(ol)
    expect(stop(ol)).toBe('a')
    // The chosen one gone (deleted, or out of the loaded page): the newest again.
    ol.querySelector('[data-message-id="a"]')?.remove()
    keepTabStop(ol)
    expect(stop(ol)).toBe('d')
  })
})
