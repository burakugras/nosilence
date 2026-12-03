// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import type { Message } from '../api/messages'
import {
  agoText,
  threadLink,
  threadTitle,
  unreadThreads,
  withoutThreadReply,
  withThreadReply,
} from './threads'

const msg = (over: Partial<Message> = {}): Message => ({
  id: 'r',
  seq: 1,
  channel_id: 't1',
  text: 'Plans?',
  author: { id: 'me', display_name: 'Me' },
  inserted_at: '2026-12-03T10:00:00Z',
  ...over,
})

const reply = (by: string, over: Partial<Message> = {}) =>
  msg({
    id: `x${by}`,
    seq: 2,
    thread_id: 'r',
    author: { id: by, display_name: by },
    inserted_at: '2026-12-03T10:05:00Z',
    ...over,
  })

describe('thread titles (ADR 0040)', () => {
  it('is the first line, without formatting, shortened', () => {
    expect(threadTitle(msg({ text: '\n  **Saturday** plans\nmore' }))).toBe('Saturday plans')
    expect(threadTitle(msg({ text: 'a'.repeat(100) }))).toBe(`${'a'.repeat(79)}…`)
    expect(threadTitle(msg({ text: '', poll: { options: 2 } as Message['poll'] }))).toBe('Poll')
    expect(threadTitle(msg({ text: '' }))).toBe('Thread')
    expect(threadTitle(msg({ deleted: true }))).toBe('Deleted message')
  })
})

describe('live replies', () => {
  it('the first reply to my message: I follow, one unread', () => {
    const root = withThreadReply(msg(), reply('ali'), 'me')
    expect(root.thread).toEqual({
      replies: 1,
      last_at: '2026-12-03T10:05:00Z',
      following: true,
      unread: 1,
    })
  })

  it('others do not follow, unless named or writing', () => {
    const root = withThreadReply(
      msg({ author: { id: 'ali', display_name: 'Ali' } }),
      reply('can'),
      'me',
    )
    expect(root.thread).toMatchObject({ replies: 1, following: false, unread: 0 })
    const named = withThreadReply(root, reply('can', { mentions: ['me'] }), 'me')
    expect(named.thread).toMatchObject({ replies: 2, following: true, unread: 1 })
    const wrote = withThreadReply(named, reply('me'), 'me')
    expect(wrote.thread).toMatchObject({ replies: 3, following: true, unread: 0 })
  })

  it('an open thread gains no unread; a stopped one stays stopped', () => {
    const open = withThreadReply(msg(), reply('ali'), 'me', 'r')
    expect(open.thread).toMatchObject({ following: true, unread: 0 })
    const stopped = { ...open, thread: { ...open.thread!, following: false } }
    expect(withThreadReply(stopped, reply('ali'), 'me').thread).toMatchObject({
      following: false,
      unread: 0,
    })
  })

  it('a deleted reply: one fewer; the last one ends the thread', () => {
    const two = withThreadReply(withThreadReply(msg(), reply('a'), 'me'), reply('b'), 'me')
    expect(withoutThreadReply(two).thread?.replies).toBe(1)
    expect(withoutThreadReply(withoutThreadReply(two)).thread).toBeNull()
  })

  it('counts followed threads with unread replies', () => {
    const t = (following: boolean, unread: number) =>
      msg({ thread: { replies: 1, last_at: '', following, unread } })
    expect(unreadThreads([t(true, 2), t(true, 0), t(false, 3)])).toBe(1)
  })
})

describe('small texts', () => {
  it('how long ago', () => {
    const now = new Date('2026-12-03T12:00:00Z').getTime()
    expect(agoText('2026-12-03T11:59:40Z', now)).toBe('just now')
    expect(agoText('2026-12-03T11:55:00Z', now)).toBe('5 min ago')
    expect(agoText('2026-12-03T09:00:00Z', now)).toBe('3 h ago')
    expect(agoText('2026-12-02T11:00:00Z', now)).toBe('1 day ago')
    expect(agoText('2026-11-29T11:00:00Z', now)).toBe('4 days ago')
  })

  it('links open a reply in its thread', () => {
    expect(threadLink('m', 'r')).toBe('?m=m&t=r')
    expect(threadLink('m', null)).toBe('')
  })
})
