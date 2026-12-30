// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import type { LiveEvent } from '../gateway/types'
import { TextChannel } from './TextChannel'
import type { MessageApi } from './channel/messageApi'
import type { ThreadsControl } from './channel/useThreadList'

const message = (over: Partial<Message> = {}): Message => ({
  id: 'm1',
  seq: 1,
  channel_id: 't1',
  text: 'Plans for Saturday?',
  author: { id: 'a', display_name: 'Ayşe', avatar: null },
  inserted_at: new Date().toISOString(),
  reactions: [],
  ...over,
})

function setup(
  messages: Message[],
  props: { thread?: string; threads?: Partial<ThreadsControl> } = {},
) {
  const handlers = new Set<(e: LiveEvent) => void>()
  const api = {
    list: vi.fn(() =>
      Promise.resolve({ messages, has_more: false, read: null, threads_unread: 1 }),
    ),
    send: vi.fn(),
    edit: vi.fn(),
    remove: vi.fn(),
    markRead: vi.fn(() => Promise.resolve()),
    pins: vi.fn(() => Promise.resolve([])),
    react: vi.fn(),
  } as unknown as MessageApi
  const onOpen = vi.fn()
  const list = vi.fn(() => Promise.resolve([messages[0]]))
  render(
    <TextChannel
      channel={{ id: 't1', name: 'general' }}
      api={api}
      currentUserId="a"
      canDeleteAny={false}
      live={{
        generation: 1,
        subscribe: (h) => {
          handlers.add(h)
          return () => handlers.delete(h)
        },
      }}
      thread={props.thread}
      threads={props.thread ? undefined : { onOpen, list, ...props.threads }}
    />,
  )
  const emit = (e: LiveEvent) => act(() => handlers.forEach((h) => h(e)))
  return { emit, onOpen, list }
}

const reply = (over: Partial<Message> = {}) =>
  message({
    id: 'r1',
    seq: 5,
    thread_id: 'm1',
    text: 'Yes!',
    author: { id: 'b', display_name: 'Bora' },
    ...over,
  })

describe('threads in a channel (ADR 0040)', () => {
  it('a reply counts under its first message, not in the channel', async () => {
    const { emit, onOpen } = setup([message()])
    await screen.findByText('Plans for Saturday?')
    expect(screen.getByRole('button', { name: 'Threads, 1 with new replies' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Start a thread' })).toBeVisible()

    emit({ type: 'message_created', message: reply() })
    expect(screen.queryByText('Yes!')).toBeNull()
    const summary = screen.getByRole('button', { name: /1 reply/ })
    expect(within(summary).getByText('1 new')).toBeVisible()

    fireEvent.click(summary)
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open thread' }))
    expect(onOpen).toHaveBeenCalledTimes(2)

    emit({ type: 'message_deleted', id: 'r1', channel_id: 't1', thread_id: 'm1' })
    expect(screen.queryByRole('button', { name: /1 reply/ })).toBeNull()
  })

  it('the list of threads opens from the header', async () => {
    const { list, onOpen } = setup([
      message({
        thread: { replies: 3, last_at: new Date().toISOString(), following: true, unread: 0 },
      }),
    ])
    await screen.findByText('Plans for Saturday?')
    fireEvent.click(screen.getByRole('button', { name: 'Threads, 1 with new replies' }))
    const panel = await screen.findByRole('heading', { name: 'Threads' })
    expect(list).toHaveBeenCalled()
    const item = await within(panel.parentElement!).findByRole('button', {
      name: /Plans for Saturday\?\. 3 replies/,
    })
    fireEvent.click(item)
    expect(onOpen).toHaveBeenCalled()
  })

  it('an emptied first message keeps its thread, with no actions', async () => {
    setup([
      message({
        deleted: true,
        author: null,
        text: '',
        thread: { replies: 2, last_at: new Date().toISOString(), following: false, unread: 0 },
      }),
    ])
    expect(await screen.findByText('This message was deleted. Its thread stays.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Reply' })).toBeNull()
    expect(screen.getByRole('button', { name: /2 replies/ })).toBeVisible()
  })

  it("a thread's panel shows only its own replies, and no pins", async () => {
    const { emit } = setup([message(), reply()], { thread: 'm1' })
    await screen.findByText('Yes!')
    expect(screen.queryByRole('button', { name: 'Pinned messages' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Start a thread' })).toBeNull()

    emit({ type: 'message_created', message: message({ id: 'x', seq: 6, text: 'Main flow' }) })
    emit({
      type: 'message_created',
      message: reply({ id: 'r9', seq: 7, thread_id: 'other', text: 'Elsewhere' }),
    })
    emit({ type: 'message_created', message: reply({ id: 'r2', seq: 8, text: 'Me too' }) })
    expect(screen.queryByText('Main flow')).toBeNull()
    expect(screen.queryByText('Elsewhere')).toBeNull()
    expect(await screen.findByText('Me too')).toBeVisible()
  })

  it('a new thread takes the cursor, and its first message is not new (ADR 0076)', async () => {
    setup([message({ author: { id: 'b', display_name: 'Bora', avatar: null } })], {
      thread: 'm1',
    })
    await screen.findByText('Plans for Saturday?')
    await act(() => new Promise((r) => requestAnimationFrame(r)))
    expect(screen.getByRole('textbox', { name: /^Message / })).toHaveFocus()
    expect(screen.queryByText('New')).toBeNull()
    expect(screen.queryByRole('button', { name: /new message/ })).toBeNull()
  })
})
