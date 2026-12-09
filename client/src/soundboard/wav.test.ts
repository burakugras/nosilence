// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { isOneEmoji, soundProblem } from './communitySounds'
import { encodeWav, level, MAX_SECONDS, RATE, trim } from './wav'

describe('a community sound as the app keeps it', () => {
  it('starts at the first sound and keeps 5 seconds at most', () => {
    const samples = new Float32Array(RATE * 8)
    samples.fill(0.5, RATE) // a second of silence first
    const out = trim(samples)
    expect(out.length).toBe(MAX_SECONDS * RATE)
    expect(out[0]).toBe(0.5)
    expect(out[out.length - 1]).toBe(0) // faded out
  })

  it('evens the loudness and never clips', () => {
    const quiet = new Float32Array(1000).map((_, i) => 0.01 * Math.sin(i / 5))
    const loud = new Float32Array(1000).map((_, i) => (i % 2 ? 1 : -1))
    const rms = (a: Float32Array) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length)
    expect(rms(level(quiet))).toBeGreaterThan(0.1)
    expect(rms(level(loud))).toBeLessThan(0.2)
    expect(Math.max(...level(quiet).map(Math.abs))).toBeLessThanOrEqual(0.89 + 1e-6)
    expect(level(new Float32Array(10))).toEqual(new Float32Array(10))
  })

  it('is a 16-bit mono WAV', () => {
    const wav = new DataView(encodeWav(new Float32Array([0, 1, -1])))
    const text = (at: number) => String.fromCharCode(...new Uint8Array(wav.buffer, at, 4))
    expect([text(0), text(8), text(12), text(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data'])
    expect(wav.getUint16(22, true)).toBe(1)
    expect(wav.getUint32(24, true)).toBe(RATE)
    expect(wav.byteLength).toBe(44 + 6)
    expect([wav.getInt16(46, true), wav.getInt16(48, true)]).toEqual([0x7fff, -0x7fff])
  })

  it('takes one emoji and a short name', () => {
    expect(['🔊', '👍🏽', '🇹🇷', '👨‍👩‍👧'].map(isOneEmoji)).toEqual([true, true, true, true])
    expect(['', 'a', '🔊🔊', ':)'].map(isOneEmoji)).toEqual([false, false, false, false])
    expect(soundProblem('Victory', '🎺')).toBeUndefined()
    expect(soundProblem('  ', '🎺')).toBe('Give the sound a name.')
    expect(soundProblem('x'.repeat(25), '🎺')).toBe('Use at most 24 characters.')
    expect(soundProblem('Victory', 'ab')).toBe('Pick one emoji for it.')
  })
})
