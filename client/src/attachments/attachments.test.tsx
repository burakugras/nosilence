// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TextChannel } from '../communities/TextChannel'
import type { MessageApi } from '../communities/channel/messageApi'
import { Attachments } from './Attachments'
import { fileKind, fileProblem, formatSize, type AttachmentMeta } from './files'

vi.mock('./files', async (original) => ({
  ...(await original<typeof import('./files')>()),
  // As if encrypted and stored.
  openWhileShown: (m: AttachmentMeta) => ({
    link: Promise.resolve(`blob:${m.id}`),
    release: () => {},
  }),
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

describe('pictures and files (ADR 0113)', () => {
  const picture = (id: string): AttachmentMeta => ({
    id,
    name: `${id}.webp`,
    type: 'image/webp',
    size: 1000,
    key: 'k',
    iv: 'i',
    width: 800,
    height: 600,
  })

  it('two or more pictures share one grid; one stands alone', async () => {
    const { container, rerender } = render(<Attachments files={[picture('a')]} />)
    expect(container.querySelector('.attachment-grid')).toBeNull()
    rerender(<Attachments files={[picture('a'), picture('b'), picture('c')]} />)
    expect(container.querySelector('.attachment-grid.n3')?.children).toHaveLength(3)
  })

  it('the window shows the name and place, steps with the arrows, and closes on Escape', async () => {
    render(<Attachments files={[picture('a'), picture('b'), picture('c')]} />)
    const open = await screen.findByRole('button', { name: 'b.webp, open larger' })
    await waitFor(() => expect(open).toBeEnabled())
    open.focus()
    await act(async () => fireEvent.click(open))
    const dialog = await screen.findByRole('dialog', { name: 'b.webp' })
    expect(dialog).toHaveTextContent('2 of 3')
    // Focus starts on Close and stays inside.
    const close = within(dialog).getByRole('button', { name: 'Close' })
    expect(close).toHaveFocus()
    fireEvent.keyDown(close, { key: 'Tab' })
    expect(dialog.contains(document.activeElement)).toBe(true)

    await act(async () => fireEvent.keyDown(dialog, { key: 'ArrowRight' }))
    expect(await screen.findByRole('dialog', { name: 'c.webp' })).toHaveTextContent('3 of 3')
    await act(async () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' }))
    expect(await screen.findByRole('dialog', { name: 'a.webp' })).toHaveTextContent('1 of 3')
    await act(async () =>
      fireEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Previous picture' }),
      ),
    )
    expect(await screen.findByRole('dialog', { name: 'c.webp' })).toBeInTheDocument()

    // A key pressed inside goes no further (the message list would take Escape).
    const outside = vi.fn()
    document.addEventListener('keydown', outside)
    await act(async () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' }))
    document.removeEventListener('keydown', outside)
    expect(outside).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(open).toHaveFocus()
  })

  it('one picture has no steps; Close closes it', async () => {
    render(<Attachments files={[picture('a')]} />)
    const open = await screen.findByRole('button', { name: 'a.webp, open larger' })
    await waitFor(() => expect(open).toBeEnabled())
    await act(async () => fireEvent.click(open))
    const dialog = await screen.findByRole('dialog', { name: 'a.webp' })
    expect(within(dialog).queryByRole('button', { name: 'Next picture' })).toBeNull()
    expect(dialog).not.toHaveTextContent('1 of 1')
    await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Close' })))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('each kind of file has its own mark, and the card holds the whole name', () => {
    const f = (name: string, type: string) => ({ name, type })
    expect(fileKind(f('budget.pdf', 'application/pdf'))).toBe('pdf')
    expect(fileKind(f('song.mp3', 'audio/mpeg'))).toBe('audio')
    expect(fileKind(f('photos.zip', 'application/zip'))).toBe('archive')
    expect(fileKind(f('backup.tar.gz', 'application/octet-stream'))).toBe('archive')
    expect(fileKind(f('plan.txt', 'text/plain'))).toBe('text')
    expect(fileKind(f('letter.docx', ''))).toBe('text')
    expect(fileKind(f('game.exe', 'application/x-msdownload'))).toBe('other')
    render(
      <Attachments
        files={[
          {
            id: 'z',
            name: 'a long archive name.zip',
            type: 'application/zip',
            size: 10,
            key: 'k',
            iv: 'i',
          },
        ]}
      />,
    )
    const card = screen.getByRole('button', { name: /^Download a long archive name.zip/ })
    expect(card).toHaveAttribute('title', 'a long archive name.zip')
    expect(card).toHaveAttribute('data-kind', 'archive')
  })
})
