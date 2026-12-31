// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  attachClipNotice,
  clipName,
  CLIP_SECONDS,
  keepForTests,
  receiveClipNotice,
  resample,
  RETELL_FOR_MS,
  NOTICE_EVERY_MS,
  RETELL_MS,
  soften,
  stopClips,
  takeClip,
  tellClipSaved,
} from './clips'

afterEach(() => stopClips())

describe('clips (ADR 0138)', () => {
  it('keeps only the last 30 seconds, oldest first', () => {
    const rate = 100
    const total = (CLIP_SECONDS + 5) * rate
    keepForTests(
      Float32Array.from({ length: total }, (_, i) => i),
      rate,
    )
    const clip = takeClip()!
    expect(clip.rate).toBe(rate)
    expect(clip.samples).toHaveLength(CLIP_SECONDS * rate)
    expect(clip.samples[0]).toBe(5 * rate)
    expect(clip.samples.at(-1)).toBe(total - 1)
  })

  it('a call shorter than that gives what there is; none before any sound', () => {
    expect(takeClip()).toBeNull()
    keepForTests(new Float32Array([0.1, 0.2, 0.3]), 100)
    expect([...takeClip()!.samples].map((n) => +n.toFixed(1))).toEqual([0.1, 0.2, 0.3])
  })

  it('made 24 kHz by averaging; a loud mix brought under clipping', () => {
    expect([...resample(new Float32Array([1, 3, 5, 7]), 48_000, 24_000)]).toEqual([2, 6])
    expect(resample(new Float32Array(48_000), 48_000, 24_000)).toHaveLength(24_000)
    const loud = soften(new Float32Array([0.5, -2, 1]))
    expect(Math.max(...[...loud].map(Math.abs))).toBeCloseTo(0.98)
    const quiet = new Float32Array([0.2, -0.4])
    expect(soften(quiet)).toBe(quiet)
  })

  it('named for the local time', () => {
    expect(clipName('Clip', new Date(2026, 11, 25, 7, 3))).toBe('Clip 2026-12-25 07.03.wav')
  })
})

describe('the notice of a clip (ADR 0170)', () => {
  type Sent = { t: string; id: string; to?: string[] }
  let sent: Sent[]
  let others: string[]
  let detach: () => void
  const encode = (m: unknown) => new TextEncoder().encode(JSON.stringify(m))

  beforeEach(() => {
    vi.useFakeTimers()
    sent = []
    others = ['abe', 'zed']
    detach = attachClipNotice({
      others: () => others,
      send: (data, to) => {
        const { t, id } = JSON.parse(new TextDecoder().decode(data)) as Sent
        sent.push(to ? { t, id, to } : { t, id })
        return Promise.resolve()
      },
    })
  })
  afterEach(() => {
    detach()
    vi.useRealTimers()
  })

  it('is told again to who has not answered, until all have', () => {
    tellClipSaved()
    const { id } = sent[0]
    expect(sent).toEqual([{ t: 'saved', id }])
    receiveClipNotice(encode({ v: 1, t: 'heard', id }), 'abe')
    vi.advanceTimersByTime(RETELL_MS)
    expect(sent.at(-1)).toEqual({ t: 'saved', id, to: ['zed'] })
    receiveClipNotice(encode({ v: 1, t: 'heard', id }), 'zed')
    vi.advanceTimersByTime(RETELL_MS * 5)
    expect(sent).toHaveLength(2)
  })

  it('waits for who dropped out, gives up in the end, and stops with the call', () => {
    tellClipSaved()
    others = []
    vi.advanceTimersByTime(RETELL_MS * 3)
    expect(sent).toHaveLength(1)
    others = ['zed', 'new']
    vi.advanceTimersByTime(RETELL_MS)
    expect(sent.at(-1)).toMatchObject({ to: ['zed'] })
    vi.advanceTimersByTime(RETELL_FOR_MS)
    const told = sent.length
    vi.advanceTimersByTime(RETELL_FOR_MS)
    expect(sent).toHaveLength(told)

    tellClipSaved()
    detach()
    vi.advanceTimersByTime(RETELL_MS * 3)
    expect(sent).toHaveLength(told + 1)
  })

  it('shows a clip once, however often it is told, and answers each time', () => {
    const saved = encode({ v: 1, t: 'saved', id: 'c1' })
    expect(receiveClipNotice(saved, 'zed')).toBe(true)
    expect(receiveClipNotice(saved, 'zed')).toBe(false)
    expect(sent).toEqual([
      { t: 'heard', id: 'c1', to: ['zed'] },
      { t: 'heard', id: 'c1', to: ['zed'] },
    ])
    // However many they save, it is said now and then only (ADR 0204).
    const many = () =>
      Array.from({ length: 100 }, (_, i) =>
        receiveClipNotice(encode({ v: 1, t: 'saved', id: `x${i}` }), 'zed'),
      ).filter(Boolean).length
    expect(many()).toBe(0)
    vi.advanceTimersByTime(NOTICE_EVERY_MS)
    expect(many()).toBe(1)
  })

  it('takes nothing else', () => {
    for (const m of [{ v: 2, t: 'saved', id: 'c' }, { v: 1, t: 'saved' }, null, 7])
      expect(receiveClipNotice(encode(m), 'zed')).toBe(false)
    expect(receiveClipNotice(new TextEncoder().encode('not json'), 'zed')).toBe(false)
    expect(receiveClipNotice(encode({ v: 1, t: 'saved', id: 'c' }), undefined)).toBe(false)
    expect(sent).toEqual([])
  })
})
