// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'
import type { Message } from '../api/messages'
import { TextChannel } from '../communities/TextChannel'
import type { MessageApi } from '../communities/channel/messageApi'
import i18n, { setLanguage } from '../i18n'
import { paceLabel } from './slowMode'
import { compileFilter, parseWords } from './match'

describe('the word filter', () => {
  it('cleans a typed list: lines or commas, no blanks or repeats', () => {
    expect(parseWords('spam\n  Free  money , SPAM,\n\n*, scam*')).toEqual([
      'spam',
      'Free money',
      'scam*',
    ])
  })

  it('matches whole words and phrases, whatever the case or accents', () => {
    const match = compileFilter(['spam', 'free money', 'şey', 'café'])
    expect(match('This is SPAM!')).toBe('spam')
    expect(match('spammer')).toBeNull()
    expect(match('get Free\n money now')).toBe('free money')
    expect(match('bir SEY daha')).toBe('şey')
    expect(match('Bir Şey')).toBe('şey')
    expect(match('at the cafe')).toBe('café')
    expect(match('nothing here')).toBeNull()
  })

  it('a * at the start or end matches part of a word', () => {
    const match = compileFilter(['scam*', '*coin'])
    expect(match('scammers everywhere')).toBe('scam*')
    expect(match('buy bitcoin')).toBe('*coin')
    expect(match('a coin')).toBe('*coin')
    expect(match('coins')).toBeNull()
  })

  it('treats the words as text, not patterns', () => {
    const match = compileFilter(['a.b', '(x)'])
    expect(match('axb')).toBeNull()
    expect(match('see a.b')).toBe('a.b')
  })
})

describe('slow mode labels', () => {
  it('says seconds, minutes and hours', () => {
    expect(paceLabel(5)).toBe('5 seconds')
    expect(paceLabel(60)).toBe('1 minute')
    expect(paceLabel(900)).toBe('15 minutes')
    expect(paceLabel(3600)).toBe('1 hour')
  })

  it("says them in the reader's language, with its plurals (ADR 0211)", async () => {
    try {
      await setLanguage('ru')
      expect([5, 60, 300, 3600].map(paceLabel)).toEqual([
        '5 секунд',
        '1 минута',
        '5 минут',
        '1 час',
      ])
      await setLanguage('de')
      expect([60, 900].map(paceLabel)).toEqual(['1 Minute', '15 Minuten'])
      await setLanguage('tr')
      expect(paceLabel(300)).toBe('5 dakika')
    } finally {
      await setLanguage('en')
    }
  })
})

const message = (id: string, text: string, author = 'u2'): Message =>
  ({
    id,
    channel_id: 't1',
    text,
    author: { id: author, display_name: author === 'u1' ? 'Me' : 'Spammer' },
    inserted_at: new Date().toISOString(),
  }) as Message

function api(messages: Message[], send: MessageApi['send']): MessageApi {
  const ok = () => Promise.resolve()
  return {
    list: () => Promise.resolve({ messages, has_more: false, read: null }),
    send,
    edit: () => Promise.reject(new Error('not used here')),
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
const filter = compileFilter(['spam'])

afterEach(() => {
  vi.useRealTimers()
})

describe('TextChannel with automatic moderation', () => {
  it('keeps back a message with a listed word, and keeps the text', async () => {
    const send = vi.fn()
    render(
      <TextChannel
        channel={{ id: 't1', name: 'general' }}
        api={api([], send)}
        currentUserId="u1"
        canDeleteAny={false}
        live={live}
        wordFilter={filter}
      />,
    )
    await screen.findByText(/No messages yet/)
    const box = screen.getByRole('textbox', { name: 'Message #general' })
    fireEvent.change(box, { target: { value: 'buy my Spam' } })
    await act(async () => {
      fireEvent.keyDown(box, { key: 'Enter' })
    })
    expect(screen.getByRole('alert')).toHaveTextContent(
      '"spam" is not allowed in this community. Change it to send.',
    )
    expect(send).not.toHaveBeenCalled()
    expect(box).toHaveValue('buy my Spam')
  })

  it("hides others' messages with a listed word until the reader asks", async () => {
    render(
      <TextChannel
        channel={{ id: 't1', name: 'general' }}
        api={api([message('m1', 'cheap spam here'), message('m2', 'my spam', 'u1')], vi.fn())}
        currentUserId="u1"
        canDeleteAny={false}
        live={live}
        wordFilter={filter}
      />,
    )
    await screen.findByText(/Hidden by this community's word filter/)
    expect(screen.queryByText('cheap spam here')).toBeNull()
    // The writer's own message shows: they wrote it.
    expect(screen.getByText('my spam')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
    expect(screen.getByText('cheap spam here')).toBeInTheDocument()
  })

  it('waits after each message in slow mode, calmly', async () => {
    const send = vi.fn((_id: string, text: string) => Promise.resolve(message('s1', text, 'u1')))
    render(
      <TextChannel
        channel={{ id: 't1', name: 'general' }}
        api={api([], send as MessageApi['send'])}
        currentUserId="u1"
        canDeleteAny={false}
        live={live}
        slowMode={10}
      />,
    )
    await screen.findByText(/No messages yet/)
    expect(screen.getByText('Slow mode: one message every 10 seconds')).toBeInTheDocument()
    vi.useFakeTimers({ shouldAdvanceTime: false })
    const box = screen.getByRole('textbox', { name: 'Message #general' })
    fireEvent.change(box, { target: { value: 'hello' } })
    await act(async () => {
      fireEvent.keyDown(box, { key: 'Enter' })
    })
    expect(send).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Slow mode: you can send again in 10 seconds')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
    // Not an error.
    expect(screen.queryByRole('alert')).toBeNull()

    act(() => vi.advanceTimersByTime(10_000))
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
  })

  it("follows the server's slow mode count", async () => {
    const send = vi.fn(() =>
      Promise.reject(
        new ApiError('Slow mode is on. Try again in 7 seconds.', 429, {}, 7, 'slow_mode'),
      ),
    )
    render(
      <TextChannel
        channel={{ id: 't1', name: 'general' }}
        api={api([], send)}
        currentUserId="u1"
        canDeleteAny={false}
        live={live}
        slowMode={30}
      />,
    )
    await screen.findByText(/No messages yet/)
    const box = screen.getByRole('textbox', { name: 'Message #general' })
    fireEvent.change(box, { target: { value: 'again' } })
    await act(async () => {
      fireEvent.keyDown(box, { key: 'Enter' })
    })
    expect(screen.getByText('Slow mode: you can send again in 7 seconds')).toBeInTheDocument()
    expect(box).toHaveValue('again')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it("says in the app's language that a poll has to wait too", async () => {
    await setLanguage('tr')
    try {
      const send = vi.fn(() => Promise.reject(new ApiError('', 429, {}, 7, 'slow_mode')))
      render(
        <TextChannel
          channel={{ id: 't1', name: 'general' }}
          api={api([], send)}
          currentUserId="u1"
          canDeleteAny={false}
          live={live}
          slowMode={30}
        />,
      )
      const box = await screen.findByRole('textbox', { name: /#general/ })
      fireEvent.change(box, { target: { value: 'hello' } })
      await act(async () => {
        fireEvent.keyDown(box, { key: 'Enter' })
      })
      fireEvent.click(screen.getByRole('button', { name: i18n.t('communities.createAPoll') }))
      const label = (value: number) => i18n.t('communities.option', { value })
      fireEvent.change(screen.getByLabelText(i18n.t('communities.question')), {
        target: { value: 'When?' },
      })
      fireEvent.change(screen.getByLabelText(label(1)), { target: { value: 'Now' } })
      fireEvent.change(screen.getByLabelText(label(2)), { target: { value: 'Later' } })
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: i18n.t('communities.sendPoll') }))
      })
      expect(send).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('dialog')).toHaveTextContent('Yavaş mod: 7 saniye')
    } finally {
      await setLanguage('en')
    }
  })
})
