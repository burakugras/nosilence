// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Message } from '../api/messages'
import type { LiveEvent } from '../gateway/types'
import { LIVE_SLACK, MAX_LOADED } from './messageHistory'
import { TextChannel } from './TextChannel'

// A channel of 1000 messages, served 50 at a time (ADR 0061).
const TOTAL = 1000
const msg = (n: number): Message => ({
  id: `m${String(n).padStart(4, '0')}`,
  seq: n,
  channel_id: 't1',
  text: `message ${n}`,
  author: { id: 'u2', display_name: 'u2' },
  inserted_at: new Date(Date.UTC(2026, 10, 20, 10) + n * 60_000).toISOString(),
})
const seqOf = (id: string) => Number(id.slice(1))
const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => msg(from + i))

vi.mock('../api/messages', () => ({
  // By a message's place (`seq`), which leads on though it is gone (ADR 0214).
  listMessages: (_c: string, cursor?: { before?: string; after?: string }) => {
    if (cursor?.before) {
      const before = Number(cursor.before)
      return Promise.resolve({ messages: range(before - 50, before - 1), has_more: before > 51 })
    }
    if (cursor?.after) {
      const after = Number(cursor.after)
      const last = Math.min(TOTAL, after + 50)
      return Promise.resolve({
        messages: range(after + 1, last),
        has_more: true,
        has_newer: last < TOTAL,
      })
    }
    return Promise.resolve({
      messages: range(TOTAL - 49, TOTAL),
      has_more: true,
      read: { message_id: msg(TOTAL).id, seq: TOTAL },
    })
  },
  reactToMessage: () => Promise.resolve(),
  listReactors: () => Promise.resolve({ names: [], total: 0 }),
  listPollVoters: () => Promise.resolve({ names: [], total: 0 }),
  votePoll: () => Promise.resolve(),
  endPoll: () => Promise.resolve(),
  listPins: () => Promise.resolve([]),
  pinMessage: () => Promise.resolve(),
  markRead: () => Promise.resolve(),
  sendMessage: () => Promise.reject(new Error('not used here')),
  deleteMessage: () => Promise.resolve(),
  editMessage: () => Promise.reject(new Error('not used here')),
}))

// jsdom has no layout: every list item is 100 px high, one under another.
// The lines between days (ADR 0093) take no room here.
const rowsOf = (list: Element) => list.querySelectorAll(':scope > li:not(.day-divider)')

beforeAll(() => {
  const define = (name: string, get: (this: HTMLElement) => number) =>
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get })
  define('offsetTop', function () {
    return this.tagName === 'LI' ? [...rowsOf(this.parentElement!)].indexOf(this) * 100 : 0
  })
  define('offsetHeight', function () {
    return this.tagName === 'LI' && !this.classList.contains('day-divider') ? 100 : 0
  })
  define('clientHeight', function () {
    return this.tagName === 'OL' ? 100 : 0
  })
  define('scrollHeight', function () {
    return this.tagName === 'OL' ? rowsOf(this).length * 100 : 0
  })
})

// Hundreds of rows take a while to draw under a busy test run: the waits
// get the time the tests have, not the default second.
const WAIT = { timeout: 10_000 }

async function setup() {
  let handler: (e: LiveEvent) => void = () => {}
  const live = {
    generation: 1,
    subscribe: (h: (e: LiveEvent) => void) => {
      handler = h
      return () => {}
    },
  }
  render(
    <TextChannel
      channel={{ id: 't1', name: 'general' }}
      currentUserId="u1"
      canDeleteAny={false}
      live={live}
    />,
  )
  const list = await screen.findByRole('list', { name: 'Messages' }, WAIT)
  await screen.findByText(`message ${TOTAL}`, {}, WAIT)
  return {
    list,
    emit: (e: LiveEvent) => act(() => handler(e)),
    /** Several live messages at once, as a busy channel sends them. */
    emitMany: (ms: Message[]) =>
      act(() => ms.forEach((message) => handler({ type: 'message_created', message }))),
  }
}

const shown = (list: HTMLElement) =>
  [...list.querySelectorAll('[data-message-id]')].map((li) =>
    seqOf(li.getAttribute('data-message-id')!),
  )

/** Clicks a load button with the list at its top, until `seq` is first. */
async function loadOlderUntil(list: HTMLElement, first: number) {
  while (shown(list)[0] !== first) {
    const before = shown(list)[0]
    list.scrollTop = 0
    fireEvent.click(screen.getByRole('button', { name: 'Load older messages' }))
    await screen.findByText(`message ${before - 50}`, {}, WAIT)
  }
}

// Hundreds of rows drawn in jsdom: slower than most tests. Alone the long
// one takes about 6 s; a full parallel run makes it several times slower.
describe('TextChannel keeps at most MAX_LOADED messages', { timeout: 60_000 }, () => {
  it('going back lets the newest go and keeps the place; going forward brings them back', async () => {
    const { list, emit } = await setup()
    await loadOlderUntil(list, TOTAL - MAX_LOADED + 1)
    expect(shown(list)).toHaveLength(MAX_LOADED)
    expect(screen.queryByRole('button', { name: 'Load newer messages' })).toBeNull()

    // One more page: the newest 50 go; the message that was first stays where it was.
    const anchor = TOTAL - MAX_LOADED + 1
    list.scrollTop = 0
    fireEvent.click(screen.getByRole('button', { name: 'Load older messages' }))
    await screen.findByText(`message ${anchor - 50}`, {}, WAIT)
    const s = shown(list)
    expect(s).toHaveLength(MAX_LOADED)
    expect([s[0], s[s.length - 1]]).toEqual([anchor - 50, TOTAL - 50])
    // It was 100 px down (under the button); it is still 100 px from the top.
    const li = list.querySelector<HTMLElement>(`[data-message-id="${msg(anchor).id}"]`)!
    expect(li.offsetTop - list.scrollTop).toBe(100)
    expect(screen.getByRole('button', { name: 'Load newer messages' })).toBeTruthy()

    // Something new while the past is shown: no gap, the strip says so.
    emit({ type: 'message_created', message: msg(TOTAL + 1) })
    expect(screen.queryByText(`message ${TOTAL + 1}`)).toBeNull()
    expect(screen.getByRole('button', { name: /New messages · Jump to present/ })).toBeTruthy()

    // Forward again: the oldest go, still never more than MAX_LOADED.
    const last = TOTAL - 50
    fireEvent.click(screen.getByRole('button', { name: 'Load newer messages' }))
    await screen.findByText(`message ${TOTAL}`, {}, WAIT)
    const t = shown(list)
    expect(t).toHaveLength(MAX_LOADED)
    expect(t[t.length - 1]).toBe(TOTAL)
    const kept = list.querySelector<HTMLElement>(`[data-message-id="${msg(last).id}"]`)!
    expect(kept).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Load newer messages' })).toBeNull()
  })

  it('a long stay at the present lets the oldest go, never what is on screen', async () => {
    const { list, emitMany } = await setup()
    // The reader looks at the newest loaded message; others keep writing.
    const watched = TOTAL
    const at = (n: number) => list.querySelector<HTMLElement>(`[data-message-id="${msg(n).id}"]`)
    list.scrollTop = at(watched)!.offsetTop
    fireEvent.scroll(list)
    const top = at(watched)!.offsetTop - list.scrollTop
    let n = TOTAL + MAX_LOADED + 1
    emitMany(range(TOTAL + 1, n))
    // Everything above it went; it stays, where it was.
    expect(shown(list)[0]).toBe(watched)
    expect(at(watched)!.offsetTop - list.scrollTop).toBe(top)
    expect(screen.getByRole('button', { name: 'Load older messages' })).toBeTruthy()

    // Read on to the end: once past the slack, the far end goes.
    list.scrollTop = list.scrollHeight - list.clientHeight
    fireEvent.scroll(list)
    const more = MAX_LOADED + LIVE_SLACK + 1 - shown(list).length
    emitMany(range(n + 1, n + more))
    n += more
    const s = shown(list)
    expect(s).toHaveLength(MAX_LOADED)
    expect(s[s.length - 1]).toBe(n)
  })

  it('someone who went away does not gather the whole day below their view (ADR 0202)', async () => {
    const { list, emitMany } = await setup()
    list.scrollTop = list.scrollHeight - list.clientHeight
    fireEvent.scroll(list)
    for (let i = 0; i < 3; i++)
      emitMany(range(TOTAL + 1 + i * MAX_LOADED, TOTAL + (i + 1) * MAX_LOADED))
    expect(shown(list).length).toBeLessThanOrEqual(MAX_LOADED + LIVE_SLACK)
    // Where they were is still there, and the way to the present.
    expect(shown(list)).toContain(TOTAL)
    expect(screen.getByRole('button', { name: /New messages · Jump to present/ })).toBeTruthy()
  })
})
