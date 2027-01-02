// SPDX-License-Identifier: AGPL-3.0-only
// Places pinned to the top of the sidebar (ADR 0161).
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CommunitySummary } from '../api/communities'
import type { PinnedChannel, SidebarPin } from '../api/sidebarPins'
import { followCommunities } from '../communities/communityList'
import { emitUserEventForTests } from '../gateway/userLive'
import { NotificationMenu } from '../notifications/NotificationMenu'
import { refreshConversations } from '../social/conversationsStore'
import { PinnedPlaces } from './PinnedPlaces'
import { followPins, keepCounts, reloadPins, showCounts } from './pinsStore'

const api = vi.hoisted(() => ({
  listSidebarPins: vi.fn(),
  addSidebarPin: vi.fn(),
  removeSidebarPin: vi.fn(),
  orderSidebarPins: vi.fn(),
}))
vi.mock('../api/sidebarPins', () => api)

const channel = (id: string, over: Partial<PinnedChannel> = {}): PinnedChannel => ({
  type: 'channel',
  id,
  community_id: 'c1',
  name: id,
  kind: 'text',
  announcement: false,
  unread: 0,
  mentions: 0,
  ...over,
})

/** What the server holds. */
let server: SidebarPin[]
const stops: (() => void)[] = []

beforeEach(async () => {
  vi.clearAllMocks()
  api.listSidebarPins.mockImplementation(async () => server)
  api.orderSidebarPins.mockImplementation(async (ids: string[]) => {
    server = ids.map((id) => server.find((p) => p.id === id)!)
  })
  api.removeSidebarPin.mockImplementation(async (_type: string, id: string) => {
    server = server.filter((p) => p.id !== id)
  })
  api.addSidebarPin.mockImplementation(async (_type: string, id: string) => {
    server = [...server, channel(id)]
  })
  stops.push(
    followCommunities(async () => [{ id: 'c1', name: 'Oyun' } as unknown as CommunitySummary]),
  )
  await refreshConversations(async () => [
    {
      id: 'dm',
      kind: 'direct',
      name: null,
      unread: 2,
      members: [
        { id: 'me', display_name: 'Me' },
        { id: 'u2', display_name: 'Ayşe' },
      ],
    } as never,
  ])
})

afterEach(() => act(() => stops.splice(0).forEach((stop) => stop())))

async function shown(pins: SidebarPin[]) {
  server = pins
  await act(async () => {
    stops.push(followPins())
  })
  render(<PinnedPlaces path="/" currentUserId="me" />)
}
const names = () =>
  screen.getAllByRole('link').map((l) => l.querySelector('.name')?.textContent ?? '')
const notify = (over: object) =>
  act(() =>
    emitUserEventForTests('notify', {
      community_id: 'c1',
      channel_id: 'general2',
      message_id: 'm',
      ...over,
    }),
  )

describe('the pinned list', () => {
  it('is not drawn while empty; shows channels with their community, and people', async () => {
    await shown([])
    expect(screen.queryByText('Pinned')).toBeNull()
    server = [
      channel('general2', { unread: 3 }),
      { type: 'conversation', id: 'dm' },
      channel('gone', { community_id: 'left' }),
    ]
    await act(() => reloadPins())
    expect(names()).toEqual(['general2', 'Ayşe'])
    expect(screen.getByRole('link', { name: /general2 in Oyun, 3 unread/ })).toHaveAttribute(
      'href',
      '/c/c1/general2',
    )
    expect(screen.getByRole('link', { name: /Ayşe/ })).toHaveAttribute('href', '/messages/dm')
  })

  it('counts new messages; the community on screen counts its own', async () => {
    await shown([channel('general2')])
    const row = () => screen.getByRole('link').textContent
    notify({})
    notify({ thread_id: 't' })
    expect(row()).toContain(', 1 unread')
    notify({ mentioned: true })
    expect(row()).toContain('1 mention')

    // Open: its view's numbers, and the same message is not counted twice.
    act(() => showCounts('c1', { general2: 5 }, {}))
    notify({})
    expect(row()).toContain(', 5 unread')
    // Read there, then left: it stays read.
    act(() => showCounts('c1', { general2: 0 }, { general2: 0 }))
    act(() => keepCounts('c1'))
    expect(row()).not.toContain('unread')
    notify({})
    expect(row()).toContain(', 1 unread')
  })

  it('a channel renamed, or a counted message deleted, shows at once (ADR 0215)', async () => {
    server = [channel('general', { unread: 1 })]
    await act(async () => void stops.push(followPins()))
    render(<PinnedPlaces path="/" currentUserId="me" />)
    expect(screen.getByRole('link', { name: /general/ })).toHaveTextContent('1')
    server = [channel('general', { name: 'news' })]
    act(() => emitUserEventForTests('messages_gone', { ids: ['x'] }))
    const link = await screen.findByRole('link', { name: /news/ })
    expect(link).not.toHaveTextContent('1')
    server = [channel('general', { name: 'plans' })]
    act(() => emitUserEventForTests('places_changed', {}))
    expect(await screen.findByRole('link', { name: /plans/ })).toBeInTheDocument()
  })

  it('a message its counts have already adds nothing (ADR 0175)', async () => {
    await shown([channel('general2', { unread: 2, unread_to: 7 })])
    notify({ seq: 7 })
    expect(screen.getByRole('link').textContent).toContain(', 2 unread')
    notify({ seq: 8 })
    expect(screen.getByRole('link').textContent).toContain(', 3 unread')
  })

  it('moves with Shift and the arrows, and by dragging; quick moves keep the last order', async () => {
    await shown([channel('a'), channel('b'), channel('c')])
    const row = (name: string) => screen.getByRole('link', { name: `${name} in Oyun` })
    row('c').focus()
    // The first is still being saved when the second is made.
    let first = () => {}
    api.orderSidebarPins.mockImplementationOnce(() => new Promise<void>((r) => (first = r)))
    const up = () =>
      act(async () => void fireEvent.keyDown(row('c'), { key: 'ArrowUp', shiftKey: true }))
    await up()
    await up()
    expect(names()).toEqual(['c', 'a', 'b'])
    expect(api.orderSidebarPins).toHaveBeenCalledTimes(1)
    await act(async () => first())
    expect(names()).toEqual(['c', 'a', 'b'])
    expect(api.orderSidebarPins).toHaveBeenLastCalledWith(['c', 'a', 'b'])
    expect(screen.getByRole('status')).toHaveTextContent('c: 1 of 3')

    const data = { setData: vi.fn(), effectAllowed: '' }
    const entry = (name: string) => row(name).closest('li')!
    fireEvent.dragStart(entry('c'), { dataTransfer: data })
    fireEvent.dragOver(entry('b'), { dataTransfer: data })
    await act(async () => fireEvent.drop(entry('b'), { dataTransfer: data }))
    expect(names()).toEqual(['a', 'b', 'c'])
  })

  it('takes one off at once, and brings it back when that fails', async () => {
    await shown([channel('a'), channel('b')])
    const off = () => screen.getByRole('button', { name: 'Take a off the top of the sidebar' })
    api.removeSidebarPin.mockRejectedValueOnce(new Error('offline'))
    await act(async () => fireEvent.click(off()))
    expect(names()).toEqual(['a', 'b'])
    await act(async () => fireEvent.click(off()))
    expect(names()).toEqual(['b'])
  })

  it('brings it back with no connection at all too (ADR 0216)', async () => {
    await shown([channel('a'), channel('b')])
    api.removeSidebarPin.mockRejectedValueOnce(new Error('offline'))
    api.listSidebarPins.mockRejectedValueOnce(new Error('offline'))
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Take a off the top of the sidebar' })),
    )
    expect(names()).toEqual(['a', 'b'])
  })
})

it("the bell's menu pins a channel and takes it off; a community's has no pinning", async () => {
  await shown([])
  const anchor = document.body.appendChild(document.createElement('button'))
  const closed = vi.fn()
  const menu = (type: 'channel' | 'community') => (
    <NotificationMenu type={type} id="x" name="x" anchor={anchor} onClose={closed} />
  )
  const view = render(menu('channel'))
  const button = (name: string) =>
    within(screen.getByRole('dialog')).queryByRole('button', { name })
  await act(async () => fireEvent.click(button('Pin to the top of the sidebar')!))
  expect(closed).toHaveBeenCalled()
  expect(names()).toEqual(['x'])
  view.rerender(menu('channel'))
  expect(button('Take off the top of the sidebar')).not.toBeNull()
  view.rerender(menu('community'))
  expect(button('Take off the top of the sidebar')).toBeNull()
  anchor.remove()
})
