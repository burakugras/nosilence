// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'
import type { ScheduledWire } from '../api/scheduled'
import { emitUserEventForTests } from '../gateway/userLive'
import { ScheduledBar } from './ScheduledBar'
import {
  followScheduled,
  placeOf,
  reloadScheduled,
  scheduleMessage,
  setScheduledServerForTests,
  useScheduled,
  type ScheduledServer,
} from './scheduledStore'

// Sealing is the keys' business (tested there): here the "ciphertext" is the text.
vi.mock('../keys/sealedMessages', () => ({
  sealMessage: vi.fn(async (_place: unknown, _where: string, text: string) => ({
    ciphertext: btoa(text),
    key_version: 2,
    search_tokens: [],
  })),
  openText: vi.fn(async (_place: unknown, _where: string, s: { ciphertext: string }) =>
    atob(s.ciphertext),
  ),
}))
vi.mock('../keys/groupKeys', () => ({ refreshKeyring: vi.fn(async () => undefined) }))
const toasts = vi.hoisted(() => [] as string[])
vi.mock('../ui/toasts', () => ({ toast: (text: string) => toasts.push(text) }))

const inHour = () => new Date(Date.now() + 3_600_000).toISOString()

const wire = (over: Partial<ScheduledWire> = {}): ScheduledWire => ({
  id: 's1',
  channel_id: 'ch',
  community_id: 'co',
  conversation_id: null,
  thread: null,
  reply_to: null,
  ciphertext: btoa('see you at nine'),
  key_version: 1,
  send_at: inHour(),
  held: null,
  problem: null,
  ...over,
})

function fakeServer(list: ScheduledWire[]) {
  const server = {
    list: vi.fn(async () => list),
    create: vi.fn(async (body: { ciphertext: string; send_at: string; client_id: string }) =>
      wire({ id: 'new', ciphertext: body.ciphertext, send_at: body.send_at }),
    ),
    update: vi.fn(async (id: string, body: { ciphertext?: string; send_at?: string }) => {
      const before = list.find((s) => s.id === id) ?? wire({ id })
      return { ...before, ...body, held: null }
    }),
    sendNow: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
  }
  setScheduledServerForTests(server as unknown as ScheduledServer)
  return server
}

function Here({ where, thread }: { where: string; thread?: string }) {
  const items = useScheduled(where, thread)
  return (
    <ScheduledBar
      items={items}
      typed={(text) => text}
      prepare={(text) =>
        text.trim() ? { text: text.trim(), extras: { mentions: ['u2'] } } : { problem: 'Empty' }
      }
    />
  )
}

beforeEach(() => {
  toasts.length = 0
})

afterEach(async () => {
  fakeServer([])
  await reloadScheduled()
  setScheduledServerForTests(null)
})

describe('scheduled messages (ADR 0121)', () => {
  it('knows the place that seals each one', () => {
    expect(placeOf(wire({ thread: 'root' }))).toEqual({
      place: { kind: 'community', id: 'co' },
      where: 'ch',
      thread: 'root',
    })
    expect(placeOf(wire({ channel_id: null, community_id: null, conversation_id: 'dm' }))).toEqual({
      place: { kind: 'conversation', id: 'dm' },
      where: 'dm',
    })
  })

  it('an older, slower answer does not bring back what has gone', async () => {
    const server = fakeServer([])
    render(<Here where="ch" />)
    const answers: ((list: ScheduledWire[]) => void)[] = []
    server.list.mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
    const older = reloadScheduled()
    const newer = reloadScheduled()
    await act(async () => {
      answers[1]([])
      await newer
      answers[0]([wire()])
      await older
    })
    expect(screen.queryByRole('button', { name: '1 scheduled message' })).toBeNull()

    // Nor one from before a change made here: the list is asked for again.
    const before = reloadScheduled()
    await act(async () => {
      await scheduleMessage(
        { place: { kind: 'community', id: 'co' }, where: 'ch' },
        'later',
        {},
        new Date(Date.now() + 600_000),
      )
      answers[2]([])
      await before
    })
    expect(server.list).toHaveBeenCalledTimes(4)
    expect(screen.getByRole('button', { name: '1 scheduled message' })).toBeInTheDocument()
    await act(async () => answers[3]([wire({ id: 'new' })]))
    expect(screen.getByRole('button', { name: '1 scheduled message' })).toBeInTheDocument()
  })

  it('schedules a sealed text with its place, mentions and time; again after a new key', async () => {
    const server = fakeServer([])
    server.create.mockRejectedValueOnce(new ApiError('the key has changed', 409))
    const when = new Date(Date.now() + 600_000)
    await scheduleMessage(
      { place: { kind: 'community', id: 'co' }, where: 'ch', thread: 'root' },
      'later',
      { mentions: ['u2'], reply_to: 'm1' },
      when,
    )
    expect(server.create).toHaveBeenCalledTimes(2)
    expect(server.create).toHaveBeenLastCalledWith({
      ciphertext: btoa('later'),
      key_version: 2,
      search_tokens: [],
      mentions: ['u2'],
      reply_to: 'm1',
      channel_id: 'ch',
      thread: 'root',
      send_at: when.toISOString(),
      client_id: expect.any(String) as string,
    })
    // The same message, so the same number (ADR 0198).
    const [first, second] = server.create.mock.calls.map(([body]) => body.client_id)
    expect(second).toBe(first)
  })

  it('shows those going here; one held for a new key is sealed again at once', async () => {
    const server = fakeServer([
      wire(),
      wire({ id: 's2', held: 'key', ciphertext: btoa('old key') }),
      wire({ id: 's3', channel_id: 'other' }),
      wire({ id: 's4', thread: 'root' }),
    ])
    await act(() => reloadScheduled())
    expect(server.update).toHaveBeenCalledWith('s2', {
      ciphertext: btoa('old key'),
      key_version: 2,
      search_tokens: [],
    })

    render(<Here where="ch" />)
    fireEvent.click(screen.getByRole('button', { name: '2 scheduled messages' }))
    const list = screen.getByRole('list', { name: 'Scheduled messages' })
    expect(list).toHaveTextContent('see you at nine')
    expect(list).toHaveTextContent('old key')
    expect(list).toHaveTextContent('Waiting to be sealed with the new key')
  })

  it('one just scheduled can be edited before the list is loaded again (ADR 0215)', async () => {
    const server = fakeServer([])
    // A server from before this did not say which community it goes to.
    const unsaid = { community_id: null }
    server.create.mockResolvedValueOnce(wire({ ...unsaid, ciphertext: btoa('at nine') }))
    const edited = wire({ ...unsaid, ciphertext: btoa('at ten') })
    server.update.mockResolvedValueOnce({ ...edited, held: null })
    render(<Here where="ch" />)
    const at = { place: { kind: 'community' as const, id: 'co' }, where: 'ch' }
    await act(() => scheduleMessage(at, 'at nine', {}, new Date(inHour())))
    fireEvent.click(screen.getByRole('button', { name: '1 scheduled message' }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    const box = screen.getByLabelText('Edit scheduled message')
    fireEvent.change(box, { target: { value: 'at ten' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByLabelText('Edit scheduled message')).toBeNull())
    expect(server.update).toHaveBeenCalledTimes(1)
    expect(screen.getByText('at ten')).toBeInTheDocument()
  })

  it('edits, sends now and deletes', async () => {
    const server = fakeServer([wire(), wire({ id: 's2', ciphertext: btoa('second') })])
    await act(() => reloadScheduled())
    render(<Here where="ch" />)
    fireEvent.click(screen.getByRole('button', { name: '2 scheduled messages' }))

    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0])
    const box = screen.getByLabelText('Edit scheduled message')
    fireEvent.change(box, { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Empty')

    fireEvent.change(box, { target: { value: 'at ten instead' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByLabelText('Edit scheduled message')).toBeNull())
    expect(screen.getByText('at ten instead')).toBeInTheDocument()
    expect(server.update).toHaveBeenCalledWith('s1', {
      ciphertext: btoa('at ten instead'),
      key_version: 2,
      search_tokens: [],
      mentions: ['u2'],
      mention: null,
    })

    fireEvent.click(screen.getAllByRole('button', { name: 'Send now' })[0])
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '1 scheduled message' })).toBeInTheDocument(),
    )
    expect(server.sendNow).toHaveBeenCalledWith('s1')
    expect(toasts).toContain('Message sent')

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: /scheduled/ })).toBeNull())
    expect(server.remove).toHaveBeenCalledWith('s2')
  })

  it('says why one could not go', async () => {
    fakeServer([wire({ held: 'failed', problem: 'reply_gone' })])
    await act(() => reloadScheduled())
    render(<Here where="ch" />)
    fireEvent.click(screen.getByRole('button', { name: '1 scheduled message' }))
    expect(screen.getByRole('note')).toHaveTextContent('The message it answers was deleted.')
    // Held for good: sending now is still offered, to try again.
    expect(screen.getByRole('button', { name: 'Send now' })).toBeInTheDocument()
  })

  it('follows the other devices and says when one went late', async () => {
    const server = fakeServer([])
    const stop = followScheduled()
    await waitFor(() => expect(server.list).toHaveBeenCalledOnce())
    emitUserEventForTests('scheduled_changed', {})
    await waitFor(() => expect(server.list).toHaveBeenCalledTimes(2))
    emitUserEventForTests('scheduled_sent', { id: 's1', late: false })
    expect(toasts).toEqual([])
    emitUserEventForTests('scheduled_sent', { id: 's1', late: true })
    expect(toasts[0]).toMatch(/sent late/)
    stop()
  })
})
