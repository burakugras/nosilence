// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import { forgetKept, forgetKeptOf, keep, recall } from '../data/memoryCache'
import type { LiveEvent } from '../gateway/types'
import { messagesKey, type KeptMessages } from './keptMessages'
import {
  forgetGoneChannels,
  noteInKept,
  READY_AFTER_MS,
  READY_CHANNELS,
  readyChannel,
  readyInTurn,
  readyWhenNear,
  worthReadying,
} from './readyChannels'

type Page = { messages: Message[]; has_more: boolean; read: { seq: number } | null }
const asked = vi.hoisted(() => [] as { id: string; answer: (page: unknown) => void }[])
vi.mock('../keys/sealedMessages', () => ({
  channelApi: () => ({
    list: (id: string) => new Promise((answer) => asked.push({ id, answer })),
  }),
}))

const msg = (id: string, channel = 'a', more: Partial<Message> = {}) =>
  ({
    id,
    channel_id: channel,
    seq: Number(id.slice(1)),
    author: { id: 'u1', display_name: 'Ann' },
    reactions: [],
    ...more,
  }) as unknown as Message
const page = (...messages: Message[]): Page => ({ messages, has_more: false, read: { seq: 1 } })
const kept = (channel: string) =>
  recall<KeptMessages>(messagesKey(channel))?.messages.map((m) => m.id)
const event = (e: unknown) => e as LiveEvent

beforeEach(() => {
  asked.length = 0
  forgetKept()
})
afterEach(() => vi.useRealTimers())

describe('a channel made ready (ADR 0192)', () => {
  it('has its latest page in memory, asked for once', async () => {
    const first = readyChannel('c', 'a')
    await readyChannel('c', 'a')
    asked[0].answer(page(msg('m1'), msg('m2')))
    await first
    await readyChannel('c', 'a')
    expect(asked).toHaveLength(1)
    expect(recall(messagesKey('a'))).toMatchObject({ hasMore: false, readSeq: 1 })
    expect(kept('a')).toEqual(['m1', 'm2'])
  })

  it.each([
    ['signing out', () => forgetKept()],
    ['leaving the community', () => forgetKeptOf('c')],
    [
      'a message deleted there',
      () => noteInKept('c', event({ type: 'message_deleted', id: 'm1', channel_id: 'a' }), 'b'),
    ],
  ])('an answer that comes after %s is not kept', async (_what, meanwhile) => {
    const ready = readyChannel('c', 'a')
    meanwhile()
    asked[0].answer(page(msg('m1')))
    await ready
    expect(kept('a')).toBeUndefined()
  })

  it('does not replace what the user has opened meanwhile', async () => {
    const ready = readyChannel('c', 'a')
    keep(messagesKey('a'), { messages: [msg('m9')], hasMore: false, readSeq: 9 }, 'c')
    asked[0].answer(page(msg('m1')))
    await ready
    expect(kept('a')).toEqual(['m9'])
  })

  it('is one with something new first; a muted one only when the user is named', () => {
    const channels = ['a', 'b', 'c', 'd'].map((id) => ({ id, kind: 'text' }))
    channels.push({ id: 'v', kind: 'voice' }, { id: 'w', kind: 'voice' })
    const muted = (id: string) => id === 'b' || id === 'd'
    expect(worthReadying(channels, { b: 2, c: 1, v: 1 }, { d: 1 }, muted)).toEqual([
      'd',
      'c',
      'v',
      'a',
    ])
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `${i}`, kind: 'text' }))
    expect(worthReadying(many, {}, {}, () => false)).toHaveLength(READY_CHANNELS)
  })

  it('comes one after another, and no more once stopped', async () => {
    vi.useFakeTimers()
    const stop = readyInTurn('c', () => ['a', 'b', 'd'])
    expect(asked).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(READY_AFTER_MS + 5000)
    expect(asked.map((x) => x.id)).toEqual(['a'])
    asked[0].answer(page())
    await vi.advanceTimersByTimeAsync(200)
    expect(asked.map((x) => x.id)).toEqual(['a', 'b'])
    stop()
    asked[1].answer(page())
    await vi.advanceTimersByTimeAsync(5000)
    expect(asked).toHaveLength(2)
  })

  it('is asked for when pointed at, not when passed over', async () => {
    vi.useFakeTimers()
    const a = readyWhenNear('c', 'near-a')
    const b = readyWhenNear('c', 'near-b')
    a.onPointerEnter({ pointerType: 'mouse' })
    a.onPointerLeave()
    b.onPointerEnter({ pointerType: 'mouse' })
    await vi.advanceTimersByTimeAsync(500)
    expect(asked.map((x) => x.id)).toEqual(['near-b'])
  })
})

describe('what happens to kept messages while their channel is closed', () => {
  beforeEach(() => {
    const value = { messages: [msg('m1'), msg('m2')], hasMore: false, readSeq: 0 }
    keep(messagesKey('a'), value, 'c')
    keep(messagesKey('a', 't'), { ...value, messages: [msg('m2'), msg('m3')] }, 'c')
  })

  it('a new one is added, but not a reply in a thread', () => {
    noteInKept('c', event({ type: 'message_created', message: msg('m4') }), 'b')
    noteInKept(
      'c',
      event({ type: 'message_created', message: msg('m5', 'a', { thread_id: 't' }) }),
      'b',
    )
    expect(kept('a')).toEqual(['m1', 'm2', 'm4'])
  })

  it('a deleted one is gone from memory, in threads too', () => {
    noteInKept('c', event({ type: 'message_deleted', id: 'm2', channel_id: 'a' }), 'b')
    expect(kept('a')).toEqual(['m1'])
    expect(recall<KeptMessages>(messagesKey('a', 't'))?.messages.map((m) => m.id)).toEqual(['m3'])
    noteInKept('c', event({ type: 'messages_deleted', ids: ['m1'] }), 'b')
    expect(kept('a')).toEqual([])
  })

  it('those of a deleted account go with it', () => {
    noteInKept(
      'c',
      event({ type: 'account_deleted', user_id: 'u1', messages_deleted: true }),
      undefined,
    )
    expect(kept('a')).toEqual([])
  })

  it('a deleted channel takes its messages and threads along', () => {
    keep(messagesKey('b'), { messages: [], hasMore: false, readSeq: 0 }, 'c')
    forgetGoneChannels('c', [{ id: 'b' }])
    expect(kept('a')).toBeUndefined()
    expect(recall(messagesKey('a', 't'))).toBeUndefined()
    expect(kept('b')).toEqual([])
  })
})
