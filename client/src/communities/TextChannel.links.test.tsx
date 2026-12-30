// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import { TextChannel } from './TextChannel'
import type { MessageApi } from './channel/messageApi'

vi.mock('../links/preview', async (original) => ({
  ...(await original<typeof import('../links/preview')>()),
  makePreview: vi.fn((url: string) =>
    Promise.resolve({
      url,
      title: 'Catan rules',
      site: 'example.org',
      picture: { blob: new Blob(['x']), name: 'preview.webp', type: 'image/webp' },
    }),
  ),
}))

vi.mock('../attachments/files', async (original) => ({
  ...(await original<typeof import('../attachments/files')>()),
  uploadPrepared: vi.fn(() =>
    Promise.resolve({
      id: 'p1',
      name: 'preview.webp',
      type: 'image/webp',
      size: 1,
      key: 'k',
      iv: 'i',
    }),
  ),
}))

const message = (over: Partial<Message> = {}): Message => ({
  id: 'm1',
  seq: 1,
  channel_id: 't1',
  text: 'hello',
  author: { id: 'b', display_name: 'Bora' },
  inserted_at: new Date().toISOString(),
  reactions: [],
  ...over,
})

function setup(messages: Message[] = [message()]) {
  const api = {
    list: vi.fn(() => Promise.resolve({ messages, has_more: false, read: null })),
    send: vi.fn((_id: string, text: string) =>
      Promise.resolve(message({ id: 'm2', seq: 2, text, author: { id: 'a', display_name: 'A' } })),
    ),
    edit: vi.fn(),
    remove: vi.fn(),
    markRead: vi.fn(() => Promise.resolve()),
    pins: vi.fn(() => Promise.resolve([])),
    react: vi.fn(),
  } as unknown as MessageApi & { send: ReturnType<typeof vi.fn> }
  render(
    <TextChannel
      channel={{ id: 't1', name: 'general' }}
      api={api}
      currentUserId="a"
      canDeleteAny={false}
      live={{ generation: 1, subscribe: () => () => undefined }}
    />,
  )
  return api
}

describe('link previews (ADR 0041)', () => {
  it('a card is made for the first link and goes with the message', async () => {
    const api = setup()
    const box = await screen.findByRole('textbox', { name: 'Message #general' })
    fireEvent.change(box, { target: { value: 'look https://example.org/catan' } })
    expect(
      await screen.findByRole('link', { name: 'Catan rules' }, { timeout: 3000 }),
    ).toBeVisible()
    fireEvent.keyDown(box, { key: 'Enter' })
    await waitFor(() => expect(api.send).toHaveBeenCalled())
    expect(api.send.mock.calls[0][2]).toMatchObject({
      link: {
        url: 'https://example.org/catan',
        title: 'Catan rules',
        site: 'example.org',
        image: { id: 'p1' },
      },
    })
  })

  it('a card taken off is not made again for that link', async () => {
    const api = setup()
    const box = await screen.findByRole('textbox', { name: 'Message #general' })
    fireEvent.change(box, { target: { value: 'https://example.org/x' } })
    fireEvent.click(
      await screen.findByRole('button', { name: 'Remove the link preview' }, { timeout: 3000 }),
    )
    fireEvent.change(box, { target: { value: 'https://example.org/x again' } })
    await new Promise((r) => setTimeout(r, 900))
    expect(screen.queryByRole('link', { name: 'Catan rules' })).toBeNull()
    fireEvent.keyDown(box, { key: 'Enter' })
    await waitFor(() => expect(api.send).toHaveBeenCalled())
    expect(api.send.mock.calls[0][2].link).toBeUndefined()
  })

  it("a message's card shows under its text", async () => {
    setup([
      message({ link: { url: 'https://example.org/', title: 'Example', description: 'A page' } }),
    ])
    expect(await screen.findByRole('link', { name: 'Example' })).toHaveAttribute(
      'href',
      'https://example.org/',
    )
    expect(screen.getByText('A page')).toBeVisible()
  })
})
