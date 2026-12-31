// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatLength } from './video'
import {
  attachWatch,
  getWatch,
  hostPosition,
  openWatch,
  receiveWatch,
  resetWatchForTests,
  sameVideo,
  SETTLED_MS,
  SILENT_MS,
  someoneJoined,
  someoneLeft,
  startWatch,
  stopWatch,
  type WatchSession,
} from './watchTogether'

const encode = (m: unknown) => new TextEncoder().encode(JSON.stringify(m))
const decode = (d: Uint8Array) => JSON.parse(new TextDecoder().decode(d))

const film = { kind: 'file' as const, name: 'film.mp4', size: 1000, duration: 600 }

const session = (change: Partial<WatchSession> = {}): WatchSession => ({
  id: 's1',
  host: 'bob',
  hostName: 'Bob',
  source: film,
  playing: true,
  position: 10,
  startedAt: 100,
  ...change,
})

describe('watching a video together (ADR 0127)', () => {
  let sent: unknown[]
  beforeEach(() => {
    vi.useFakeTimers()
    sent = []
    attachWatch({
      selfId: 'me',
      selfName: () => 'Me',
      nameOf: (id) => ({ bob: 'Bob', eve: 'Eve' })[id] ?? '',
      send: async (d) => {
        sent.push(decode(d))
      },
    })
  })
  afterEach(() => {
    resetWatchForTests()
    vi.useRealTimers()
  })

  it('takes a session only from the host it names', () => {
    receiveWatch(encode({ v: 1, t: 'session', session: session() }), 'eve')
    expect(getWatch().session).toBeNull()
    receiveWatch(encode({ v: 1, t: 'session', session: session() }), 'bob')
    expect(getWatch()).toMatchObject({ open: true, src: null, session: { id: 's1', host: 'bob' } })
  })

  it('ignores broken messages', () => {
    receiveWatch(new TextEncoder().encode('{nope'), 'bob')
    receiveWatch(encode({ v: 2, t: 'session', session: session() }), 'bob')
    receiveWatch(encode({ v: 1, t: 'session', session: { ...session(), position: -1 } }), 'bob')
    receiveWatch(
      encode({ v: 1, t: 'session', session: { ...session(), source: { kind: 'attachment' } } }),
      'bob',
    )
    expect(getWatch().session).toBeNull()
  })

  it('ends when the host stops, leaves or goes silent', () => {
    receiveWatch(encode({ v: 1, t: 'session', session: session() }), 'bob')
    receiveWatch(encode({ v: 1, t: 'end', id: 's1' }), 'eve')
    expect(getWatch().session).not.toBeNull()
    receiveWatch(encode({ v: 1, t: 'end', id: 's1' }), 'bob')
    expect(getWatch().session).toBeNull()

    receiveWatch(encode({ v: 1, t: 'session', session: session() }), 'bob')
    someoneLeft('eve')
    expect(getWatch().session).not.toBeNull()
    someoneLeft('bob')
    expect(getWatch().session).toBeNull()

    receiveWatch(encode({ v: 1, t: 'session', session: session() }), 'bob')
    vi.advanceTimersByTime(SILENT_MS - 1000)
    receiveWatch(encode({ v: 1, t: 'session', session: session({ position: 20 }) }), 'bob')
    vi.advanceTimersByTime(SILENT_MS - 1000)
    expect(getWatch().session?.position).toBe(20)
    vi.advanceTimersByTime(2000)
    expect(getWatch().session).toBeNull()
  })

  it('keeps a hidden video hidden as the host goes on', () => {
    receiveWatch(encode({ v: 1, t: 'session', session: session() }), 'bob')
    openWatch(false)
    receiveWatch(encode({ v: 1, t: 'session', session: session({ playing: false }) }), 'bob')
    expect(getWatch()).toMatchObject({ open: false, session: { playing: false } })
  })

  it('the host sends the start, a beat for late joiners, and the end', () => {
    expect(startWatch(film, 'blob:x', false)).toBe(true)
    expect(sent).toEqual([
      { v: 1, t: 'session', session: expect.objectContaining({ host: 'me', hostName: 'Me' }) },
    ])
    vi.advanceTimersByTime(5000)
    expect(sent).toHaveLength(2)
    stopWatch()
    expect(sent[2]).toMatchObject({ v: 1, t: 'end' })
    expect(getWatch().session).toBeNull()
  })

  it('cannot start while someone else plays', () => {
    receiveWatch(encode({ v: 1, t: 'session', session: session() }), 'bob')
    expect(startWatch(film, 'blob:x', false)).toBe(false)
    expect(getWatch().session?.host).toBe('bob')
  })

  it('one that plays is not taken over, and its host has their own name (ADR 0204)', () => {
    const hear = (change: Partial<WatchSession>, from: string) =>
      receiveWatch(encode({ v: 1, t: 'session', session: session(change) }), from)
    const eve = { id: 's2', host: 'eve', hostName: 'Bob', startedAt: 0 }
    hear({}, 'bob')
    // Under its own number.
    hear({ ...eve, id: 's1' }, 'eve')
    expect(getWatch().session?.host).toBe('bob')
    vi.advanceTimersByTime(SETTLED_MS / 2)
    hear({}, 'bob')
    vi.advanceTimersByTime(SETTLED_MS / 2 + 1)
    hear(eve, 'eve')
    expect(getWatch().session?.host).toBe('bob')
    // The user came back to a call that went on: what plays there counts.
    someoneJoined(true)
    hear(eve, 'eve')
    expect(getWatch().session).toMatchObject({ host: 'eve', hostName: 'Eve' })
  })

  it('of two started at once, the earlier one stays', () => {
    startWatch(film, 'blob:x', false)
    const mine = getWatch().session!
    // A later one from Bob: ignored, and Bob hears ours again.
    receiveWatch(
      encode({ v: 1, t: 'session', session: session({ startedAt: mine.startedAt + 1 }) }),
      'bob',
    )
    expect(getWatch().session?.id).toBe(mine.id)
    expect(sent).toHaveLength(2)
    // An earlier one: ours ends and Bob's is followed.
    receiveWatch(
      encode({ v: 1, t: 'session', session: session({ startedAt: mine.startedAt - 1 }) }),
      'bob',
    )
    expect(getWatch().session?.host).toBe('bob')
  })

  it('reckons where the host is now', () => {
    expect(hostPosition(session({ position: 10 }), 1000, 3500)).toBe(12.5)
    expect(hostPosition(session({ position: 10, playing: false }), 1000, 3500)).toBe(10)
  })

  it('matches a copy by its size or its length', () => {
    expect(sameVideo(film, { size: 1000 }, 1)).toBe(true)
    expect(sameVideo(film, { size: 5 }, 601)).toBe(true)
    expect(sameVideo(film, { size: 5 }, 590)).toBe(false)
  })

  it('writes lengths readably', () => {
    expect(formatLength(247)).toBe('4:07')
    expect(formatLength(3909)).toBe('1:05:09')
  })
})
