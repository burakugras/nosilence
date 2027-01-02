// SPDX-License-Identifier: AGPL-3.0-only
// Messages deleted while this app was away, or while a page was on its way,
// do not stay on the screen or come back to it (ADR 0214).
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Message, MessagePage } from '../api/messages'
import type { LiveEvent } from '../gateway/types'
import { TextChannel } from './TextChannel'

const PAGE = 5
const msg = (n: number, text = `message ${n}`): Message => ({
  id: `m${n}`,
  seq: n,
  channel_id: 't1',
  text,
  author: { id: 'u2', display_name: 'Deniz' },
  inserted_at: new Date(Date.UTC(2027, 0, 2, 10) + n * 1000).toISOString(),
})

const server = vi.hoisted(() => ({
  all: [] as Message[],
  /** Holds the answers to older pages until it is called. */
  hold: undefined as Promise<void> | undefined,
}))

vi.mock('../api/messages', async (original) => ({
  ...(await original<typeof import('../api/messages')>()),
  listMessages: async (_c: string, c: { before?: string; after?: string } = {}) => {
    const all = [...server.all]
    let page: MessagePage
    if (c.after) {
      const rest = all.filter((m) => m.seq > Number(c.after))
      page = { messages: rest.slice(0, PAGE), has_more: true, has_newer: rest.length > PAGE }
    } else {
      const rest = all.filter((m) => !c.before || m.seq < Number(c.before))
      page = { messages: rest.slice(-PAGE), has_more: rest.length > PAGE }
    }
    if (c.before) await server.hold
    return page
  },
  markRead: () => Promise.resolve(),
  listPins: () => Promise.resolve([]),
}))

let tell: (e: LiveEvent) => void = () => {}
const subscribe = (h: (e: LiveEvent) => void) => {
  tell = h
  return () => {}
}
const view = (generation: number) => (
  <TextChannel
    channel={{ id: 't1', name: 'general' }}
    currentUserId="u1"
    canDeleteAny={false}
    live={{ generation, subscribe }}
  />
)
const older = () => screen.getByRole('button', { name: 'Load older messages' })

describe('a deleted message', () => {
  beforeEach(() => {
    server.all = Array.from({ length: 20 }, (_, i) => msg(i + 1))
    server.hold = undefined
  })

  it('goes from the older part too once back online, and older ones still load', async () => {
    const { rerender } = render(view(1))
    await screen.findByText('message 16')
    fireEvent.click(older())
    await screen.findByText('message 11')
    fireEvent.click(older())
    await screen.findByText('message 6')

    // Away: the oldest one shown goes, and one in the middle; another is edited.
    server.all = server.all
      .filter((m) => m.seq !== 6 && m.seq !== 9)
      .map((m) => (m.seq === 12 ? msg(12, 'message twelve') : m))
    rerender(view(2))
    expect(await screen.findByText('message twelve')).toBeInTheDocument()
    expect(screen.queryByText('message 6')).toBeNull()
    expect(screen.queryByText('message 9')).toBeNull()
    for (const n of [7, 8, 10, 11, 13, 16, 20])
      expect(screen.getByText(`message ${n}`)).toBeInTheDocument()

    fireEvent.click(older())
    expect(await screen.findByText('message 5')).toBeInTheDocument()
    expect(screen.queryByText('message 6')).toBeNull()
  })

  it('does not come back with a page that was on its way', async () => {
    render(view(1))
    await screen.findByText('message 16')
    let arrive = () => {}
    server.hold = new Promise((resolve) => (arrive = resolve))
    fireEvent.click(older())
    // Read before it was deleted, heard after.
    await act(async () =>
      tell({ type: 'message_deleted', id: 'm13', channel_id: 't1' } as LiveEvent),
    )
    await act(async () => arrive())
    expect(await screen.findByText('message 12')).toBeInTheDocument()
    expect(screen.queryByText('message 13')).toBeNull()
  })
})
