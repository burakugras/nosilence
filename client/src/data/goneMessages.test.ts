// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import { emitUserEventForTests } from '../gateway/userLive'
import { followGoneMessages } from './goneMessages'
import { forgetKept, keep, recall } from './memoryCache'

const forgotten = vi.hoisted(() => vi.fn())
vi.mock('../attachments/files', () => ({ forgetFiles: forgotten }))

const msg = (id: string, by = 'u1') =>
  ({ id, author: { id: by }, attachments: [{ id: `file-${id}` }] }) as unknown as Message
const ids = (key: string) => recall<{ messages: Message[] }>(key)?.messages.map((m) => m.id)

let stop: () => void
beforeEach(() => {
  forgetKept()
  forgotten.mockClear()
  stop = followGoneMessages()
  keep('messages:c1', { messages: [msg('m1'), msg('m2', 'u2')], hasMore: false, readSeq: 0 })
})
afterEach(() => stop())

it('a message deleted anywhere leaves memory, with its files and what quotes it (ADR 0193)', () => {
  keep('inbox:u:all:false', [{ item: {}, message: msg('m1') }])
  keep('saved:u', [{ entry: 'e', message: msg('m2') }])
  keep('lobby:c', { c1: { id: 'm1', text: 'x' } })
  emitUserEventForTests('messages_gone', { ids: ['m1'] })
  expect(ids('messages:c1')).toEqual(['m2'])
  expect(forgotten).toHaveBeenCalledWith(['file-m1'])
  expect(recall('inbox:u:all:false')).toBeUndefined()
  expect(recall('lobby:c')).toBeUndefined()
  expect(recall('saved:u')).toBeDefined()
})

it('so do all of someone who deleted their account', () => {
  emitUserEventForTests('messages_gone', { author_id: 'u2' })
  expect(ids('messages:c1')).toEqual(['m1'])
})

it('and those of conversations; an edited one is read afresh', () => {
  keep('messages:d1', { messages: [msg('d1'), msg('d2')], hasMore: false, readSeq: 0 })
  emitUserEventForTests('dm_deleted', { id: 'd1', conversation_id: 'd1' })
  expect(ids('messages:d1')).toEqual(['d2'])
  emitUserEventForTests('dm_updated', { id: 'd2', conversation_id: 'd1' })
  expect(recall('messages:d1')).toBeUndefined()
  expect(ids('messages:c1')).toEqual(['m1', 'm2'])
})
