// SPDX-License-Identifier: AGPL-3.0-only
// The media gallery (ADR 0162).
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FilesPage, Message } from '../api/messages'
import type { AttachmentMeta } from '../attachments/files'
import type { LiveEvent } from '../gateway/types'
import { closeRightPanels } from '../layout/rightPanel'
import { MediaButton } from './MediaButton'
import { MediaPanel } from './MediaPanel'
import { setMediaPlace, useMediaPlace, type MediaPlace } from './mediaStore'

const opened = vi.hoisted(() => vi.fn(async (meta: { id: string }) => `blob:${meta.id}`))
vi.mock('../attachments/files', async (original) => ({
  ...(await original<typeof import('../attachments/files')>()),
  openWhileShown: (m: AttachmentMeta) => ({ link: opened(m), release: () => {} }),
}))
const went = vi.hoisted(() => vi.fn())
vi.mock('../router', async (original) => ({
  ...(await original<typeof import('../router')>()),
  navigate: went,
}))

const file = (name: string, type: string, over: Partial<AttachmentMeta> = {}): AttachmentMeta => ({
  id: name,
  name,
  type,
  size: 2048,
  key: 'k',
  iv: 'i',
  ...over,
})
const sent = (
  seq: number,
  attachments: AttachmentMeta[],
  over: Partial<Message> = {},
): Message => ({
  id: `m${seq}`,
  seq,
  channel_id: 'ch',
  text: '',
  author: { id: 'u2', display_name: 'Ayşe' },
  inserted_at: '2026-12-08T10:00:00Z',
  attachments,
  ...over,
})
const cat = file('cat.webp', 'image/webp')
const dog = file('dog.webp', 'image/webp')
const plan = file('plan.pdf', 'application/pdf')

let emit: (event: LiveEvent) => void
function place(pages: FilesPage[]) {
  const files = vi.fn(async (_id: string, _before?: number) => pages.shift()!)
  const p: MediaPlace = {
    id: 'ch',
    title: 'general',
    page: '/c/co/ch',
    generation: 1,
    files,
    subscribe: (f) => {
      emit = (e) => act(() => f(e))
      return () => {}
    },
  }
  return { p, files }
}
const tiles = () =>
  screen.queryAllByRole('button', { name: /open/ }).map((b) => b.title.split('\n')[0])

beforeEach(() => vi.clearAllMocks())

describe('the panel', () => {
  it('sorts pictures and videos from files, by month; voice messages are in neither', async () => {
    const { p } = place([
      {
        has_more: false,
        messages: [
          sent(3, [cat, plan, file('clip.mp4', 'video/mp4')]),
          sent(2, [file('v', 'audio/webm', { peaks: 'x', duration: 3 })]),
          sent(1, [dog], { inserted_at: '2026-11-02T10:00:00Z', author: null }),
        ],
      },
    ])
    await act(async () => void render(<MediaPanel place={p} />))
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'December 2026',
      'November 2026',
    ])
    expect(tiles()).toEqual(['cat.webp', 'clip.mp4', 'dog.webp'])
    // A video is fetched only when it is opened.
    expect(opened.mock.calls.map(([m]) => m.id)).toEqual(['cat.webp', 'dog.webp'])

    fireEvent.click(screen.getByRole('radio', { name: 'Files' }))
    const rows = screen.getAllByRole('listitem')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('plan.pdf 2 KB · Ayşe · 8 Dec 2026')
    fireEvent.click(screen.getByRole('button', { name: 'Show plan.pdf in chat' }))
    expect(went).toHaveBeenCalledWith('/c/co/ch?m=m3')
  })

  it('opens a picture with who sent it, steps on, and goes to its message in a thread', async () => {
    const { p } = place([
      { has_more: false, messages: [sent(2, [cat]), sent(1, [dog], { thread_id: 'root' })] },
    ])
    await act(async () => void render(<MediaPanel place={p} />))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /cat.webp/ })))
    expect(within(screen.getByRole('dialog')).getByText('Ayşe · 8 Dec 2026')).toBeInTheDocument()
    await act(async () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' }))
    expect(screen.getByRole('dialog', { name: 'dog.webp' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show in chat' }))
    expect(went).toHaveBeenCalledWith('/c/co/ch?m=m1&t=root')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('goes on from the last page, follows new and deleted messages, and none comes back', async () => {
    const { p, files } = place([
      { has_more: true, messages: [sent(5, [cat])] },
      { has_more: false, messages: [sent(4, [dog]), sent(3, [file('old.webp', 'image/webp')])] },
    ])
    await act(async () => void render(<MediaPanel place={p} />))
    emit({ type: 'message_created', message: sent(6, [file('new.webp', 'image/webp')]) })
    emit({ type: 'message_created', message: sent(7, [cat], { channel_id: 'other', id: 'x' }) })
    expect(tiles()).toEqual(['new.webp', 'cat.webp'])
    emit({ type: 'message_deleted', id: 'm5', channel_id: 'ch' })
    emit({ type: 'message_deleted', id: 'm4', channel_id: 'ch' })
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Look further back' })),
    )
    expect(files).toHaveBeenLastCalledWith('ch', 5)
    expect(tiles()).toEqual(['new.webp', 'old.webp'])
    expect(screen.queryByRole('button', { name: 'Look further back' })).toBeNull()
  })

  it('says so when there is nothing, and when it could not load', async () => {
    const { p, files } = place([{ has_more: false, messages: [] }])
    files.mockRejectedValueOnce(new Error('offline'))
    await act(async () => void render(<MediaPanel place={p} />))
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the files.')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try again' })))
    expect(screen.getByText('No pictures or videos here yet.')).toBeInTheDocument()
  })
})

it('the button opens it for the place on screen; another panel or no place closes it', () => {
  function Shown() {
    return <p>{useMediaPlace()?.title ?? 'nothing'}</p>
  }
  render(
    <>
      <MediaButton />
      <Shown />
    </>,
  )
  const button = screen.getByRole('button', { name: 'Media and files' })
  let leave = () => {}
  act(() => void (leave = setMediaPlace(place([]).p)))
  fireEvent.click(button)
  expect(screen.getByText('general')).toBeInTheDocument()
  expect(button).toHaveAttribute('aria-pressed', 'true')
  act(() => leave())
  expect(screen.getByText('nothing')).toBeInTheDocument()
  act(() => void (leave = setMediaPlace(place([]).p)))
  expect(screen.getByText('general')).toBeInTheDocument()
  act(() => closeRightPanels())
  expect(screen.getByText('nothing')).toBeInTheDocument()
  act(() => leave())
})
