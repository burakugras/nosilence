// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import type { LiveEvent } from '../gateway/types'
import { setBlockedForTests } from '../social/friendsStore'
import { TextChannel } from './TextChannel'
import type { MessageApi } from './channel/messageApi'

const message = (over: Partial<Message> = {}): Message => ({
  id: 'm1',
  seq: 1,
  channel_id: 't1',
  text: 'hi @ayse, look',
  author: { id: 'c', display_name: 'Cem', avatar: null },
  inserted_at: '2026-11-27T10:00:00Z',
  mentions: ['a'],
  mention: null,
  reactions: [{ emoji: '👍', count: 2, me: true }],
  ...over,
})

const people = [
  { id: 'a', username: 'ayse', display_name: 'Ayşe' },
  { id: 'c', username: 'cem', display_name: 'Cem' },
]

function setup(
  messages: Message[] = [message()],
  onOpenPerson?: (person: { id: string }, anchor: HTMLElement) => void,
  readOnly?: string,
) {
  const handlers = new Set<(e: LiveEvent) => void>()
  const api = {
    list: vi.fn(() => Promise.resolve({ messages, has_more: false, read: null })),
    send: vi.fn((_id: string, text: string) =>
      Promise.resolve(
        message({ id: 'm2', seq: 2, text, author: { id: 'a', display_name: 'Ayşe' } }),
      ),
    ),
    edit: vi.fn(),
    remove: vi.fn(),
    markRead: vi.fn(() => Promise.resolve()),
    pins: vi.fn(() => Promise.resolve([])),
    react: vi.fn(() => Promise.resolve()),
  } as unknown as MessageApi & { react: ReturnType<typeof vi.fn>; send: ReturnType<typeof vi.fn> }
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
      people={people}
      onOpenPerson={onOpenPerson}
      readOnly={readOnly}
    />,
  )
  const emit = (e: LiveEvent) => act(() => handlers.forEach((h) => h(e)))
  return { api, emit }
}

describe('reactions and mentions in the chat (ADR 0017)', () => {
  it('a message that mentions the reader stands out, with the @name highlighted', async () => {
    setup()
    // Shown by display name, written as @username (ADR 0068).
    const text = await screen.findByText('@Ayşe')
    expect(text).toHaveClass('mention')
    expect(text).toHaveAttribute('title', '@ayse')
    expect(text.closest('li')).toHaveClass('mentions-me')
  })

  it('an author’s name or a mention opens the person’s card (ADR 0069)', async () => {
    const open = vi.fn()
    setup([message()], open)
    fireEvent.click(await screen.findByRole('button', { name: 'Cem' }))
    expect(open).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'c', display_name: 'Cem' }),
      expect.any(HTMLElement),
    )
    fireEvent.click(screen.getByRole('button', { name: '@Ayşe' }))
    expect(open).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'a', username: 'ayse' }),
      expect.any(HTMLElement),
    )
  })

  it('without a card to open, names and mentions stay text', async () => {
    setup()
    await screen.findByText('@Ayşe')
    expect(screen.queryByRole('button', { name: 'Cem' })).toBeNull()
    expect(screen.queryByRole('button', { name: '@Ayşe' })).toBeNull()
  })

  it('a reaction toggles at once; others’ reactions arrive live', async () => {
    const { api, emit } = setup()
    const mine = await screen.findByRole('button', { name: '👍 2, including you' })
    fireEvent.click(mine)
    expect(await screen.findByRole('button', { name: '👍 1' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(api.react).toHaveBeenCalledWith('m1', '👍', false)

    emit({
      type: 'reaction_changed',
      message_id: 'm1',
      channel_id: 't1',
      emoji: '🎉',
      user_id: 'c',
      added: true,
    })
    expect(screen.getByRole('button', { name: '🎉 1' })).toBeInTheDocument()
  })

  it('React opens the quick reactions', async () => {
    const { api } = setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Add reaction' }))
    const picker = screen.getByRole('dialog', { name: 'Add reaction' })
    fireEvent.click(within(picker).getByRole('button', { name: 'React with 🔥' }))
    expect(api.react).toHaveBeenCalledWith('m1', '🔥', true)
    expect(screen.queryByRole('dialog', { name: 'Add reaction' })).toBeNull()
    expect(screen.getByRole('button', { name: '🔥 1, including you' })).toBeInTheDocument()
  })

  it('a refused reaction is taken back and explained', async () => {
    const { api } = setup()
    api.react.mockRejectedValueOnce(new Error('nope'))
    fireEvent.click(await screen.findByRole('button', { name: '👍 2, including you' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '👍 2, including you' })).toBeInTheDocument(),
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save the reaction.')
  })

  it('typing @ suggests people; the pick goes into the text and is sent as a mention', async () => {
    const { api } = setup([])
    const box = await screen.findByRole('textbox', { name: 'Message #general' })
    fireEvent.change(box, { target: { value: 'hey @ce', selectionStart: 7 } })
    const list = screen.getByRole('listbox', { name: 'Mention someone' })
    expect(within(list).getAllByRole('option')).toHaveLength(1)
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(box).toHaveValue('hey @cem ')
    expect(screen.queryByRole('listbox')).toBeNull()

    await act(async () => {
      fireEvent.keyDown(box, { key: 'Enter' })
    })
    expect(api.send).toHaveBeenCalledWith('t1', 'hey @cem', {
      id: expect.any(String),
      mentions: ['c'],
      mention: null,
      reply_to: null,
    })
  })

  it('people the user blocked are not suggested, and their mentions do not stand out (ADR 0019)', async () => {
    setBlockedForTests(['c'])
    try {
      setup()
      const text = await screen.findByText('@Ayşe')
      expect(text.closest('li')).not.toHaveClass('mentions-me')
      const box = screen.getByRole('textbox', { name: 'Message #general' })
      fireEvent.change(box, { target: { value: '@ce', selectionStart: 3 } })
      expect(screen.queryByRole('listbox')).toBeNull()
    } finally {
      setBlockedForTests([])
    }
  })

  it('when writing is not possible, a note stands in for the composer', async () => {
    const handlers = new Set<(e: LiveEvent) => void>()
    render(
      <TextChannel
        channel={{ id: 'd1', name: 'Ayşe' }}
        api={
          {
            list: () => Promise.resolve({ messages: [], has_more: false, read: null }),
            markRead: () => Promise.resolve(),
            pins: () => Promise.resolve([]),
          } as unknown as MessageApi
        }
        currentUserId="me"
        canDeleteAny={false}
        live={{ generation: 1, subscribe: (h) => (handlers.add(h), () => handlers.delete(h)) }}
        closed="You cannot send messages in this conversation."
      />,
    )
    expect(await screen.findByRole('note')).toHaveTextContent('You cannot send messages')
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('an announcement channel: a note for the composer, reactions still work (ADR 0131)', async () => {
    const { api } = setup(undefined, undefined, 'Only moderators post in this channel.')
    expect(await screen.findByRole('note')).toHaveTextContent('Only moderators post')
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: '👍 2, including you' }))
    expect(api.react).toHaveBeenCalledWith('m1', '👍', false)
  })

  it('a reply shows the original above it; Reply sends it, Escape gives up (ADR 0021)', async () => {
    const original = message({
      id: 'm1',
      text: 'Akşam oyuna geliyor musun?',
      mentions: [],
      reactions: [],
    })
    const reply = message({
      id: 'm2',
      seq: 2,
      text: 'Geliyorum',
      author: { id: 'a', display_name: 'Ayşe' },
      mentions: [],
      reactions: [],
      reply_to: {
        id: 'm1',
        author: { id: 'c', display_name: 'Cem' },
        text: 'Akşam oyuna geliyor musun?',
      },
    })
    const gone = message({
      id: 'm3',
      seq: 3,
      mentions: [],
      reactions: [],
      reply_to: { id: 'x', deleted: true },
    })
    const { api } = setup([original, reply, gone])

    expect(
      await screen.findByRole('button', { name: /^Reply to Cem: Akşam oyuna/ }),
    ).toBeInTheDocument()
    expect(screen.getByText('Original message was deleted')).toBeInTheDocument()

    const rows = screen.getAllByRole('button', { name: 'Reply' })
    fireEvent.click(rows[0])
    expect(screen.getByText('Replying to')).toHaveTextContent('Replying to Cem')
    // What is answered shows too, in one line (ADR 0076).
    expect(screen.getByText('Replying to')).toHaveTextContent('Akşam oyuna geliyor musun?')
    const box = screen.getByRole('textbox', { name: 'Message #general' })
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(screen.queryByText('Replying to')).toBeNull()

    fireEvent.click(rows[0])
    fireEvent.change(box, { target: { value: 'tamam', selectionStart: 5 } })
    await act(async () => {
      fireEvent.keyDown(box, { key: 'Enter' })
    })
    expect(api.send).toHaveBeenCalledWith('t1', 'tamam', {
      id: expect.any(String),
      mentions: [],
      mention: null,
      reply_to: 'm1',
    })
    expect(screen.queryByText('Replying to')).toBeNull()
  })

  it('what could not be sent keeps its number until it is changed or has gone (ADR 0196)', async () => {
    const { api } = setup()
    const box = await screen.findByRole('textbox', { name: /^Message/ })
    const send = async (text: string) => {
      fireEvent.change(box, { target: { value: text, selectionStart: text.length } })
      await act(async () => {
        fireEvent.keyDown(box, { key: 'Enter' })
      })
    }
    const numbers = () => api.send.mock.calls.map((c) => (c[2] as { id: string }).id)
    const lost = () => api.send.mockRejectedValueOnce(new Error('no answer'))

    lost()
    await send('ok')
    await send('ok')
    expect(numbers()[1]).toBe(numbers()[0])
    // Gone: the same words again are another message.
    lost()
    await send('ok')
    expect(numbers()[2]).not.toBe(numbers()[1])
    // Changed: another one too.
    await send('ok then')
    expect(numbers()[3]).not.toBe(numbers()[2])
    // And what failed before that is forgotten.
    await send('ok')
    expect(new Set(numbers()).size).toBe(4)
  })
})

describe('where the user cannot write (ADR 0212)', () => {
  const mine = () => message({ author: { id: 'a', display_name: 'Ayşe' } })

  it('their own messages have no edit button, and deleting stays', async () => {
    setup([mine()], undefined, 'Only the owner and moderators write here.')
    expect(await screen.findByRole('button', { name: 'Delete message' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit message' })).toBeNull()
  })

  it('where they can, they edit', async () => {
    setup([mine()])
    expect(await screen.findByRole('button', { name: 'Edit message' })).toBeInTheDocument()
  })
})
