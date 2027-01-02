// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'
import type { Message } from '../api/messages'
import { TextChannel } from '../communities/TextChannel'
import type { MessageApi } from '../communities/channel/messageApi'
import { SavedPanel } from '../saved/SavedPanel'
import { SavedMark } from '../saved/SavedMark'
import { isSaved, reloadSaved, toggleSaved } from '../saved/savedStore'
import { ForwardDialog } from './ForwardDialog'
import { MAX_TARGETS, originOf, type ForwardTarget } from './origin'

const api = vi.hoisted(() => ({
  listSaved: vi.fn(),
  setSaved: vi.fn(() => Promise.resolve()),
}))

vi.mock('../api/saved', () => ({
  listSaved: api.listSaved,
  listSavedIds: () => Promise.resolve([]),
  setSaved: api.setSaved,
}))

const navigate = vi.hoisted(() => vi.fn())
// The fakes are not sealed.
vi.mock('../keys/sealedMessages', async (original) => ({
  ...(await original<typeof import('../keys/sealedMessages')>()),
  openMessage: (_place: unknown, message: unknown) => Promise.resolve(message),
}))
vi.mock('../router', async (original) => ({
  ...(await original<typeof import('../router')>()),
  navigate,
}))

const message = (over: Partial<Message> = {}): Message => ({
  id: 'm1',
  seq: 1,
  channel_id: 'ch1',
  text: 'Saturday at 8',
  author: { id: 'b', display_name: 'Bora' },
  inserted_at: '2026-12-01T10:00:00Z',
  reactions: [],
  ...over,
})

beforeEach(async () => {
  await reloadSaved(() => Promise.resolve([]))
  api.setSaved.mockReset().mockResolvedValue(undefined)
  navigate.mockReset()
})

describe('where a forwarded copy says it came from (ADR 0043)', () => {
  it('a channel by name and community, with its page; a conversation unnamed', () => {
    const source = {
      kind: 'channel' as const,
      communityId: 'c1',
      communityName: 'Board Games',
      channelKind: 'text' as const,
    }
    expect(originOf(message({ thread_id: 't1' }), 'plans', source)).toEqual({
      from: '#plans · Board Games',
      at: '2026-12-01T10:00:00Z',
      href: '/c/c1/ch1?m=m1&t=t1',
      community: 'c1',
    })
    expect(originOf(message(), 'Ayşe', { kind: 'conversation', group: false })).toEqual({
      from: 'a direct message',
      at: '2026-12-01T10:00:00Z',
      href: '/messages/ch1?m=m1',
      conversation: 'ch1',
    })
    const first = { from: '#old · Elsewhere', at: '2026-01-01T00:00:00Z' }
    expect(originOf(message({ forwarded: first }), 'plans', source)).toBe(first)
  })
})

describe('saved messages', () => {
  it('a saved message carries a mark: a tag, or a bookmark when grouped', () => {
    const { rerender } = render(<SavedMark />)
    expect(screen.getByRole('img', { name: 'Saved' })).toHaveTextContent('Saved')
    rerender(<SavedMark compact />)
    expect(screen.getByRole('img', { name: 'Saved' })).toHaveTextContent('')
  })

  it('a save shows at once and is put back when the server refuses', async () => {
    await toggleSaved('channel', 'm1', true)
    expect(isSaved('channel', 'm1')).toBe(true)
    expect(api.setSaved).toHaveBeenCalledWith('channel', 'm1', true)
    api.setSaved.mockRejectedValueOnce(new ApiError('Too many', 422))
    await expect(toggleSaved('channel', 'm2', true)).rejects.toThrow('Too many')
    expect(isSaved('channel', 'm2')).toBe(false)
  })

  it('one that is refused does not take back another saved meanwhile (ADR 0216)', async () => {
    let refuse = () => {}
    api.setSaved.mockImplementationOnce(
      () => new Promise((_, no) => (refuse = () => no(new ApiError('Too many', 422)))),
    )
    const first = toggleSaved('channel', 'm3', true)
    await toggleSaved('channel', 'm4', true)
    refuse()
    await expect(first).rejects.toThrow('Too many')
    expect(isSaved('channel', 'm3')).toBe(false)
    expect(isSaved('channel', 'm4')).toBe(true)
  })

  it('the panel lists them with their place, opens one, and lets one go', async () => {
    api.listSaved.mockResolvedValue({
      saved: [
        {
          id: 'e1',
          saved_at: '2026-12-02T10:00:00Z',
          kind: 'channel',
          community_id: 'c1',
          community_name: 'Board Games',
          channel_name: 'plans',
          channel_kind: 'text',
          message: message(),
        },
      ],
      next: null,
    })
    render(<SavedPanel currentUserId="me" />)
    const hit = await screen.findByRole('button', { name: /Saturday at 8/ })
    expect(hit).toHaveTextContent('#plans · Board Games')
    fireEvent.click(hit)
    expect(navigate).toHaveBeenCalledWith('/c/c1/ch1?m=m1')
    api.listSaved.mockResolvedValue({ saved: [], next: null })
    fireEvent.click(screen.getByRole('button', { name: "Remove Bora's message from saved" }))
    await waitFor(() => expect(api.setSaved).toHaveBeenCalledWith('channel', 'm1', false))
    expect(await screen.findByText(/Nothing saved yet/)).toBeVisible()
  })
})

describe('the forward dialog', () => {
  const targets: ForwardTarget[] = Array.from({ length: 6 }, (_, i) => ({
    key: `channel:t${i}`,
    kind: 'channel',
    communityId: 'c1',
    channelId: `t${i}`,
    name: `#room${i}`,
    group: 'Board Games',
  }))
  const origin = { from: '#plans · Board Games', at: '2026-12-01T10:00:00Z' }

  it('up to five places, a note, one copy each; failed ones stay picked', async () => {
    const send = vi.fn((t: ForwardTarget) =>
      t.key === 'channel:t1' ? Promise.reject(new ApiError('Not allowed', 403)) : Promise.resolve(),
    )
    const onClose = vi.fn()
    render(
      <ForwardDialog
        message={message({
          attachments: [{ id: 'a', name: 'x.png', type: 'image/png', size: 1, key: 'k', iv: 'i' }],
        })}
        origin={origin}
        currentUserId="me"
        onClose={onClose}
        load={() => Promise.resolve(targets)}
        send={send}
      />,
    )
    expect(screen.getByText(/1 file/)).toBeVisible()
    for (let i = 0; i < MAX_TARGETS; i++)
      fireEvent.click(await screen.findByRole('checkbox', { name: new RegExp(`#room${i}`) }))
    expect(screen.getByRole('checkbox', { name: /#room5/ })).toBeDisabled()
    expect(screen.getByText('5 of 5 picked.')).toBeVisible()

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'room3' } })
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } })

    fireEvent.change(screen.getByLabelText('Add a message (optional)'), {
      target: { value: 'for Saturday' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Forward' }))
    await waitFor(() => expect(send).toHaveBeenCalledTimes(5))
    expect(send).toHaveBeenCalledWith(targets[0], expect.anything(), origin, 'for Saturday')
    expect(await screen.findByText('#room1: Not allowed')).toBeVisible()
    expect(screen.getByText('1 of 5 picked.')).toBeVisible()
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('in a message list', () => {
  function setup(messages: Message[]) {
    const messageApi = {
      list: vi.fn(() => Promise.resolve({ messages, has_more: false, read: null })),
      send: vi.fn(),
      edit: vi.fn(),
      remove: vi.fn(),
      markRead: vi.fn(() => Promise.resolve()),
      pins: vi.fn(() => Promise.resolve([])),
      react: vi.fn(),
    } as unknown as MessageApi
    render(
      <TextChannel
        channel={{ id: 'ch1', name: 'plans' }}
        api={messageApi}
        currentUserId="a"
        canDeleteAny={false}
        live={{ generation: 1, subscribe: () => () => undefined }}
        source={{
          kind: 'channel',
          communityId: 'c1',
          communityName: 'Board Games',
          channelKind: 'text',
        }}
      />,
    )
  }

  it('Save marks a message; Forward opens the dialog; polls are not forwarded', async () => {
    setup([
      message(),
      message({
        id: 'm2',
        seq: 2,
        text: 'Pick one',
        poll: {
          options: 2,
          multiple: false,
          ends_at: null,
          ended: false,
          choices: ['a', 'b'],
        } as unknown as Message['poll'],
      }),
    ])
    const save = await screen.findAllByRole('button', { name: 'Save message' })
    fireEvent.click(save[0])
    await waitFor(() => expect(api.setSaved).toHaveBeenCalledWith('channel', 'm1', true))
    // An icon now (ADR 0055): the pressed state says it is saved.
    expect(await screen.findByRole('button', { name: 'Remove from saved' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getAllByRole('button', { name: 'Forward message' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Forward message' }))
    expect(await screen.findByRole('dialog', { name: 'Forward message' })).toBeVisible()
  })

  it('a forwarded copy shows its mark and origin (a name only for outsiders)', async () => {
    setup([
      message({
        forwarded: {
          from: '#old · Elsewhere',
          at: '2026-11-30T09:00:00Z',
          href: '/c/x/y?m=z',
          community: 'not-mine',
        },
      }),
    ])
    expect(await screen.findByText('Forwarded')).toBeVisible()
    const from = screen.getByText(/From #old · Elsewhere/)
    expect(from.tagName).toBe('SPAN')
    act(() => undefined)
  })
})
