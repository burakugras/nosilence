// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import { Attachments } from '../attachments/Attachments'
import { TextChannel } from '../communities/TextChannel'
import type { MessageApi } from '../communities/channel/messageApi'
import {
  addFavoriteGif,
  favoriteGifs,
  favoriteOf,
  MAX_FAVORITE_BYTES,
  memoryFavorites,
  noteSent,
  openFavoriteGifs,
  removeFavoriteGif,
} from './favorites'
import { GifPicker } from './GifPicker'
import { gifsMove, setPlayGifsOn } from './play'

vi.mock('../attachments/files', async (original) => ({
  ...(await original<typeof import('../attachments/files')>()),
  // As if downloaded and decrypted.
  openWhileShown: () => ({ link: Promise.resolve('blob:gif'), release: () => {} }),
  uploadPrepared: vi.fn((p: { name: string; type: string; blob: Blob }) =>
    Promise.resolve({
      id: 'sent1',
      name: p.name,
      type: p.type,
      size: p.blob.size,
      key: 'k',
      iv: 'i',
    }),
  ),
}))

/** A "GIF": the right start, and `body` to tell them apart. */
const gif = (body: string) => new Blob([`GIF89a${body}`], { type: 'image/gif' })
const gifFile = (name: string, body: string) =>
  new File([`GIF89a${body}`], name, { type: 'image/gif' })

beforeEach(async () => {
  await openFavoriteGifs('me', memoryFavorites())
  localStorage.clear()
  // The window is in front (jsdom says no until something is focused).
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
})

describe('favourite GIFs (ADR 0042)', () => {
  it('keeps each GIF once, remembers its messages, and refuses what it cannot keep', async () => {
    expect(await addFavoriteGif(gif('a'), { name: 'cat', source: 'att1' })).toBe('added')
    expect(await addFavoriteGif(gif('a'), { source: 'att2' })).toBe('added')
    expect(favoriteGifs()).toHaveLength(1)
    expect(favoriteGifs()[0]).toMatchObject({ name: 'cat.gif', sources: ['att1', 'att2'] })
    expect(favoriteOf('att2')?.id).toBe(favoriteGifs()[0].id)

    await noteSent(favoriteGifs()[0].id, 'att3')
    expect(favoriteOf('att3')).toBeDefined()

    expect(await addFavoriteGif(new Blob(['\x89PNG....']))).toBe('not-gif')
    const big = new Blob([new Uint8Array(MAX_FAVORITE_BYTES + 1)])
    expect(await addFavoriteGif(big)).toBe('too-big')

    await removeFavoriteGif(favoriteGifs()[0].id)
    expect(favoriteGifs()).toEqual([])
  })

  it('at most 100, newest first, kept for each account', async () => {
    const kept = memoryFavorites()
    await openFavoriteGifs('me', kept)
    for (let i = 0; i < 100; i++) await addFavoriteGif(gif(`n${i}`))
    expect(await addFavoriteGif(gif('one more'))).toBe('full')

    await openFavoriteGifs('someone else', memoryFavorites())
    expect(favoriteGifs()).toEqual([])
    await openFavoriteGifs('me', kept)
    expect(favoriteGifs()).toHaveLength(100)
    const added = favoriteGifs().map((f) => f.added)
    expect([...added].sort((a, b) => b - a)).toEqual(added)
  })

  it('GIFs move unless turned off, less motion is asked, or the window is behind', () => {
    expect(gifsMove(true, false, true)).toBe(true)
    expect(gifsMove(false, false, true)).toBe(false)
    expect(gifsMove(true, true, true)).toBe(false)
    expect(gifsMove(true, false, false)).toBe(false)
  })
})

describe('the GIF picker', () => {
  it('adds GIFs from the device, sends one with a click, and lets one go', async () => {
    const onPick = vi.fn()
    render(<GifPicker onPick={onPick} />)
    expect(screen.getByText(/No favourite GIFs yet/)).toBeVisible()

    const input = screen.getByLabelText('GIF files to add')
    fireEvent.change(input, { target: { files: [gifFile('dance.gif', 'd')] } })
    fireEvent.click(await screen.findByRole('button', { name: 'Send dance.gif' }))
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ name: 'dance.gif' }))

    fireEvent.change(input, {
      target: { files: [new File(['\x89PNG'], 'photo.png', { type: 'image/png' })] },
    })
    expect(await screen.findByText('That file is not a GIF.')).toBeVisible()

    fireEvent.click(screen.getByRole('button', { name: 'Remove dance.gif from favourites' }))
    expect(await screen.findByText(/No favourite GIFs yet/)).toBeVisible()
  })

  it('a still GIF is marked, and plays when pointed at', async () => {
    setPlayGifsOn(false)
    await addFavoriteGif(gif('s'), { name: 'still' })
    const { container } = render(<GifPicker onPick={() => {}} />)
    expect(screen.getByText('GIF')).toBeVisible()
    fireEvent.mouseEnter(container.querySelector('.gif-grid li')!)
    expect(screen.queryByText('GIF')).toBeNull()
    expect(container.querySelector('.gif-pick img:not(.gif-still)')).not.toBeNull()
    setPlayGifsOn(true)
  })
})

describe('a GIF in a message', () => {
  const file = {
    id: 'att9',
    name: 'wave.gif',
    type: 'image/gif',
    size: 10,
    key: 'k',
    iv: 'i',
    width: 100,
    height: 80,
    url: 'https://store/att9',
  }

  it('is starred to keep it, and starred again to let it go', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('GIF89aw'))
    render(<Attachments files={[file]} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add to favourite GIFs' }))
    const star = await screen.findByRole('button', { name: 'Remove from favourite GIFs' })
    expect(star).toHaveAttribute('aria-pressed', 'true')
    expect(favoriteOf('att9')?.name).toBe('wave.gif')
    fireEvent.click(star)
    await waitFor(() => expect(favoriteGifs()).toEqual([]))
  })

  it('stands still while GIFs do not play', async () => {
    setPlayGifsOn(false)
    render(<Attachments files={[file]} />)
    expect(await screen.findByText('GIF')).toBeVisible()
    act(() => setPlayGifsOn(true))
    await waitFor(() => expect(screen.queryByText('GIF')).toBeNull())
    expect(screen.getByRole('img', { name: 'wave.gif' })).toHaveAttribute('src', 'blob:gif')
  })
})

describe('sending a favorite GIF', () => {
  it('goes at once as a new file, alone, and what is being written stays', async () => {
    await addFavoriteGif(gif('p'), { name: 'party' })
    const message = (over: Partial<Message> = {}): Message => ({
      id: 'm1',
      seq: 1,
      channel_id: 't1',
      text: '',
      author: { id: 'a', display_name: 'A' },
      inserted_at: new Date().toISOString(),
      reactions: [],
      ...over,
    })
    const api = {
      list: vi.fn(() => Promise.resolve({ messages: [], has_more: false, read: null })),
      send: vi.fn(() => Promise.resolve(message({ id: 'm2', seq: 2 }))),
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
    const box = await screen.findByRole('textbox', { name: 'Message #general' })
    fireEvent.change(box, { target: { value: 'half written' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send a GIF' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Send party.gif' }))
    await waitFor(() => expect(api.send).toHaveBeenCalled())
    const [, text, extra] = api.send.mock.calls[0]
    expect(text).toBe('')
    expect(extra.attachments).toEqual([expect.objectContaining({ id: 'sent1', type: 'image/gif' })])
    expect(box).toHaveValue('half written')
    expect(screen.queryByRole('dialog', { name: 'GIFs' })).toBeNull()
    await waitFor(() => expect(favoriteOf('sent1')?.name).toBe('party.gif'))
  })
})
