// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it } from 'vitest'
import {
  clipName,
  CLIP_SECONDS,
  isClipNotice,
  keepForTests,
  resample,
  soften,
  stopClips,
  takeClip,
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

  it('named for the local time; the notice is checked', () => {
    expect(clipName('Clip', new Date(2026, 11, 25, 7, 3))).toBe('Clip 2026-12-25 07.03.wav')
    const encode = (m: unknown) => new TextEncoder().encode(JSON.stringify(m))
    expect(isClipNotice(encode({ v: 1, t: 'saved' }))).toBe(true)
    expect(isClipNotice(encode({ v: 2, t: 'saved' }))).toBe(false)
    expect(isClipNotice(new TextEncoder().encode('not json'))).toBe(false)
  })
})
