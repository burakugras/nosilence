// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TextChannel, type MessageApi } from '../communities/TextChannel'
import { Attachments } from './Attachments'
import { fileProblem, formatSize, type AttachmentMeta } from './files'

vi.mock('./files', async (original) => ({
  ...(await original<typeof import('./files')>()),
  // As if encrypted and stored.
  upload: vi.fn(async (f: File): Promise<AttachmentMeta> => ({
    id: `id-${f.name}`,
    name: f.name,
    type: f.type,
    size: f.size,
    key: 'k',
    iv: 'i',
  })),
}))

describe('files (ADR 0027)', () => {
  it('sizes and limits', () => {
    expect(formatSize(2.5 * 1024 * 1024)).toBe('2.5 MB')
    expect(formatSize(300)).toBe('1 KB')
    const big = new File(['x'], 'film.mp4')
    Object.defineProperty(big, 'size', { value: 26 * 1024 * 1024 })
    expect(fileProblem(big)).toBe('"film.mp4" is over 25 MB.')
  })

  it('a message shows its other files as download cards', () => {
    render(
      <Attachments
        files={[
          { id: 'a', name: 'notes.pdf', type: 'application/pdf', size: 2048, key: 'k', iv: 'i' },
        ]}
      />,
    )
    expect(screen.getByRole('button', { name: /^Download notes.pdf/ })).toHaveTextContent('2 KB')
  })

  it('files are added, can be removed, and are sent with the message (text may be empty)', async () => {
    const send = vi.fn((_c: string, text: string) =>
      Promise.resolve({
        id: 'm9',
        seq: 9,
        channel_id: 't1',
        text,
        author: { id: 'me', display_name: 'Me' },
        inserted_at: '2026-11-30T10:00:00Z',
      }),
    )
    const api = {
      list: vi.fn(() => Promise.resolve({ messages: [], has_more: false, read: null })),
      send,
      edit: vi.fn(),
      remove: vi.fn(),
      markRead: vi.fn(() => Promise.resolve()),
      react: vi.fn(),
      reactors: vi.fn(),
      pins: vi.fn(() => Promise.resolve([])),
      pin: vi.fn(),
    } as unknown as MessageApi
    const { container } = render(
      <TextChannel
        channel={{ id: 't1', name: 'general' }}
        api={api}
        currentUserId="me"
        canDeleteAny={false}
        live={{ generation: 1, subscribe: () => () => {} }}
      />,
    )
    await screen.findByText(/No messages yet/)
    const input = container.querySelector('input[type=file]') as HTMLInputElement
    fireEvent.change(input, {
      target: {
        files: [
          new File(['a'], 'a.txt', { type: 'text/plain' }),
          new File(['b'], 'b.txt', { type: 'text/plain' }),
        ],
      },
    })
    expect(screen.getByRole('list', { name: 'Files to send' })).toHaveTextContent('a.txt')
    fireEvent.click(screen.getByRole('button', { name: 'Remove b.txt' }))

    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(send).toHaveBeenCalled())
    const [, text, extra] = send.mock.calls[0] as unknown as [
      string,
      string,
      { attachments: AttachmentMeta[] },
    ]
    expect(text).toBe('')
    expect(extra.attachments.map((a) => a.name)).toEqual(['a.txt'])
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Files to send' })).toBeNull())
  })
})
