// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setLanguage } from '../i18n'
import { afterName, newest } from './newest'

const list = vi.hoisted(() => vi.fn())
vi.mock('../keys/sealedMessages', () => ({
  channelApi: () => ({ list }),
  conversationMessages: () => ({ list }),
}))

const source = { kind: 'conversation', conversationId: 'c' } as Parameters<typeof newest>[0]
const message = (more: object) => ({
  id: 'm',
  text: '',
  author: { id: 'u2', display_name: 'Mert' },
  inserted_at: '2026-12-10T10:00:00Z',
  ...more,
})
const shown = async (more: object) => {
  list.mockResolvedValue({ messages: [message(more)] })
  const p = (await newest(source, 'u1'))!
  return [p.text, afterName(p)]
}

afterEach(() => setLanguage('en'))

// ADR 0209
describe('the newest message on a card', () => {
  it('counts the files, and goes on after the name in a small letter', async () => {
    expect(await shown({ attachments: [{}] })).toEqual(['Sent a file', 'sent a file'])
    expect(await shown({ attachments: [{}, {}, {}] })).toEqual(['Sent 3 files', 'sent 3 files'])
    expect(await shown({ sticker: 's' })).toEqual(['Sent a sticker', 'sent a sticker'])
  })

  it('leaves what somebody wrote as it is', async () => {
    expect(await shown({ text: 'Hello', attachments: [{}] })).toEqual(['Hello', 'Hello'])
  })

  it('speaks Turkish', async () => {
    await setLanguage('tr')
    expect(await shown({ attachments: [{}] })).toEqual(['Bir dosya gönderdi', 'bir dosya gönderdi'])
    expect(await shown({ attachments: [{}, {}] })).toEqual(['2 dosya gönderdi', '2 dosya gönderdi'])
  })

  it('is null where nothing is written yet', async () => {
    list.mockResolvedValue({ messages: [] })
    expect(await newest(source, 'u1')).toBeNull()
  })
})
