// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import { GifPicker } from '../gifs/GifPicker'
import { openFavoriteGifs, memoryFavorites } from '../gifs/favorites'
import { StickerContext, type StickerView } from './stickerContext'
import { isAnimated, moves, nameProblem, stickerName, type Sticker } from './stickers'
import { TextChannel } from './TextChannel'
import type { MessageApi } from './channel/messageApi'

vi.mock('../attachments/files', async (original) => ({
  ...(await original<typeof import('../attachments/files')>()),
  // As if downloaded and decrypted.
  open: vi.fn(() => Promise.resolve('blob:sticker')),
}))

const ID = '0b6f6c3e-1d2a-4f5b-9c8d-7e6f5a4b3c2d'
const GONE = '1c7a7d4f-2e3b-4a6c-8d9e-8f7a6b5c4d3e'
const wave: Sticker = {
  id: ID,
  name: 'big wave',
  file: {
    id: ID,
    name: 'sticker.png',
    type: 'image/png',
    size: 1,
    key: 'k',
    iv: 'i',
    width: 320,
    height: 160,
  },
}
const view = (list: Sticker[]): StickerView => ({
  list,
  byId: new Map(list.map((s) => [s.id, s])),
  loaded: true,
})

/** PNG chunks after the signature: a 4-byte length, the name, the data, a check. */
function png(...names: string[]) {
  const parts = [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]]
  for (const name of names)
    parts.push([0, 0, 0, 1, ...[...name].map((c) => c.charCodeAt(0)), 0, 0, 0, 0, 0])
  return new Uint8Array(parts.flat())
}

/** WebP: RIFF head, then chunks: name, 4-byte little-endian length, data. */
function webp(...names: string[]) {
  const head = [...'RIFF']
    .map((c) => c.charCodeAt(0))
    .concat(
      [0, 0, 0, 0],
      [...'WEBP'].map((c) => c.charCodeAt(0)),
    )
  const chunks = names.flatMap((n) => [...[...n].map((c) => c.charCodeAt(0)), 2, 0, 0, 0, 0, 0])
  return new Uint8Array([...head, ...chunks])
}

beforeEach(async () => {
  await openFavoriteGifs('me', memoryFavorites())
  localStorage.clear()
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
})

describe('community stickers (ADR 0065)', () => {
  it('names a sticker from its file and needs a name', () => {
    expect(stickerName('party-parrot_2.gif')).toBe('party parrot 2')
    expect(stickerName(`${'a'.repeat(60)}.png`)).toHaveLength(40)
    expect(nameProblem('  ')).toMatch(/name/)
    expect(nameProblem('wave')).toBeUndefined()
  })

  it('tells moving pictures from still ones', () => {
    expect(isAnimated('image/png', png('IHDR', 'acTL', 'IDAT'))).toBe(true)
    expect(isAnimated('image/png', png('IHDR', 'IDAT', 'acTL'))).toBe(false)
    expect(isAnimated('image/webp', webp('VP8X', 'ANIM'))).toBe(true)
    expect(isAnimated('image/webp', webp('VP8 '))).toBe(false)
    expect(isAnimated('image/jpeg', png('acTL'))).toBe(false)
    expect(moves({ type: 'image/gif' })).toBe(true)
    expect(moves({ type: 'image/png', animated: true })).toBe(true)
    expect(moves({ type: 'image/png' })).toBe(false)
  })

  it('the GIF picker has a Stickers tab only where stickers can be sent', async () => {
    const { unmount } = render(<GifPicker onPick={() => {}} />)
    expect(screen.queryByRole('tab', { name: 'Stickers' })).toBeNull()
    unmount()

    const onSticker = vi.fn()
    render(<GifPicker onPick={() => {}} stickers={[wave]} onSticker={onSticker} />)
    expect(screen.getByRole('tab', { name: 'GIFs' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('tab', { name: 'Stickers' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Send big wave' }))
    expect(onSticker).toHaveBeenCalledWith(wave)
  })

  it('an empty Stickers tab takes those who can add stickers there (ADR 0104)', () => {
    const { unmount } = render(<GifPicker onPick={() => {}} stickers={[]} onSticker={() => {}} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Stickers' }))
    expect(screen.getByText(/Its owner and moderators add them/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add stickers' })).toBeNull()
    unmount()

    const onAdd = vi.fn()
    render(<GifPicker onPick={() => {}} stickers={[]} onSticker={() => {}} onAddStickers={onAdd} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Stickers' }))
    expect(screen.getByText('This community has no stickers yet.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add stickers' }))
    expect(onAdd).toHaveBeenCalled()
  })

  it('sends a sticker as a message of its own and draws it large', async () => {
    const message = (over: Partial<Message>): Message => ({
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
      list: vi.fn(() =>
        Promise.resolve({
          messages: [
            message({ id: 'm1', sticker: ID }),
            message({ id: 'm2', seq: 2, sticker: GONE }),
          ],
          has_more: false,
          read: null,
        }),
      ),
      send: vi.fn(() => Promise.resolve(message({ id: 'm3', seq: 3, sticker: ID }))),
      edit: vi.fn(),
      remove: vi.fn(),
      markRead: vi.fn(() => Promise.resolve()),
      pins: vi.fn(() => Promise.resolve([])),
      react: vi.fn(),
    } as unknown as MessageApi & { send: ReturnType<typeof vi.fn> }
    render(
      <StickerContext.Provider value={view([wave])}>
        <TextChannel
          channel={{ id: 't1', name: 'general' }}
          api={api}
          currentUserId="a"
          canDeleteAny={false}
          live={{ generation: 1, subscribe: () => () => undefined }}
          source={{
            kind: 'channel',
            communityId: 'c1',
            communityName: 'Ekip',
            channelKind: 'text',
          }}
        />
      </StickerContext.Provider>,
    )
    const drawn = await waitFor(() => {
      const img = screen.getAllByRole('img', { name: 'big wave' })
      expect(img[0].tagName).toBe('IMG')
      return img
    })
    // Whole inside its 160 px square: 320×160 is drawn 160×80.
    expect(drawn[0]).toHaveAttribute('width', '160')
    expect(drawn[0]).toHaveAttribute('height', '80')
    expect(screen.getByText('Sticker removed')).toBeInTheDocument()
    // A sticker cannot be edited.
    expect(screen.queryByRole('button', { name: 'Edit message' })).toBeNull()

    const box = await screen.findByRole('textbox', { name: 'Message #general' })
    fireEvent.change(box, { target: { value: 'half written' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send a GIF' }))
    fireEvent.click(await screen.findByRole('tab', { name: 'Stickers' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Send big wave' }))
    await waitFor(() => expect(api.send).toHaveBeenCalled())
    const [, text, extra] = api.send.mock.calls[0]
    expect(text).toBe('')
    expect(extra.sticker).toBe(ID)
    expect(extra.attachments).toBeUndefined()
    expect(box).toHaveValue('half written')
  })

  it('a conversation has no Stickers tab', async () => {
    const api = {
      list: vi.fn(() => Promise.resolve({ messages: [], has_more: false, read: null })),
      send: vi.fn(),
      edit: vi.fn(),
      remove: vi.fn(),
      markRead: vi.fn(() => Promise.resolve()),
      pins: vi.fn(() => Promise.resolve([])),
      react: vi.fn(),
    } as unknown as MessageApi
    render(
      <StickerContext.Provider value={view([wave])}>
        <TextChannel
          channel={{ id: 't1', name: 'ayse' }}
          api={api}
          currentUserId="a"
          canDeleteAny={false}
          live={{ generation: 1, subscribe: () => () => undefined }}
          source={{ kind: 'conversation', group: false }}
        />
      </StickerContext.Provider>,
    )
    await screen.findByRole('textbox', { name: 'Message #ayse' })
    fireEvent.click(screen.getByRole('button', { name: 'Send a GIF' }))
    await screen.findByRole('dialog', { name: 'GIFs' })
    expect(screen.queryByRole('tab', { name: 'Stickers' })).toBeNull()
  })
})
