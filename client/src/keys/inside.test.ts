// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { isVoice, type AttachmentMeta } from '../attachments/files'
import { MAX_SEALED_TEXT, readInside } from './inside'

const ID = '00000000-0000-4000-8000-000000000001'
const file = { id: ID, name: 'a.png', type: 'image/png', size: 5, key: 'k', iv: 'i' }
const read = (more: object) => readInside({ v: 1, t: 'x', ...more })

describe('what travels inside a sealed message (ADR 0191)', () => {
  it('comes out as the app sealed it', () => {
    const url = 'https://example.org/a'
    const whole = {
      v: 1,
      t: `see ${url}`,
      a: [
        { ...file, width: 640, height: 480 },
        { ...file, type: 'audio/webm;codecs=opus', duration: 2.5, peaks: 'AAEC' },
        { ...file, animated: true },
      ],
      p: ['Red', 'Blue'],
      l: { u: url, t: 'A page', d: 'Words', s: 'example.org', i: file },
      f: { n: '#general', at: '2026-12-30T10:00:00Z', h: `/messages/${ID}?m=${ID}`, k: ID },
      s: ID,
    }
    expect(readInside(whole)).toEqual(whole)
  })

  it('is nothing without its version and a text', () => {
    for (const bad of [null, 5, 'x', [], {}, { v: 2, t: 'x' }, { v: 1 }, { v: 1, t: { a: 1 } }])
      expect(readInside(bad)).toBeNull()
  })

  it('leaves out what is not as it should be, and keeps the rest', () => {
    for (const bad of [
      { a: { 0: file } },
      { p: 'Red' },
      { l: 7 },
      { l: { u: 'javascript:alert(1)', t: 'x' } },
      { f: { n: 'x', at: 'never' } },
      { f: { n: 1, at: '2026-12-30T10:00:00Z' } },
      { s: 'x' },
    ])
      expect(read(bad)).toEqual({ v: 1, t: 'x' })
    expect(read({ a: [null, 7, {}, { id: 5 }, file] })?.a).toEqual([file])
    // Votes are counted by an option's place.
    expect(read({ p: ['Red', 5, 'Blue'] })?.p).toEqual(['Red', '', 'Blue'])
  })

  it('makes a whole file of an odd one', () => {
    const odd = {
      id: ID,
      name: {},
      type: 5,
      size: 'big',
      key: null,
      width: 1e9,
      height: -4,
      duration: '3',
      peaks: ['x'],
      url: 'https://elsewhere.example',
    }
    const [f] = read({ a: [odd] })!.a!
    expect(f).toEqual({
      id: ID,
      name: 'file',
      type: 'application/octet-stream',
      size: 0,
      key: '',
      iv: '',
    })
    expect(isVoice(f as AttachmentMeta)).toBe(false)
  })

  it('shows names as they are, without characters that turn them around', () => {
    const [f] = read({ a: [{ ...file, name: 'photo\u202Egnp.exe' }] })!.a!
    expect(f.name).toBe('photognp.exe')
    const [family] = read({ a: [{ ...file, name: '👨‍👩‍👧.png' }] })!.a!
    expect(family.name).toBe('👨‍👩‍👧.png')
    const from = read({ f: { n: '#gen\u2066eral\n', at: '2026-12-30T10:00:00Z' } })!.f!
    expect(from.n).toBe('#general')
  })

  it('has a card only for a link in the text', () => {
    const l = { u: 'https://evil.example', t: 'Your bank' }
    expect(readInside({ v: 1, t: 'https://bank.example', l })?.l).toBeUndefined()
    expect(readInside({ v: 1, t: 'https://evil.example', l })?.l).toEqual(l)
  })

  it('has an end', () => {
    const inside = readInside({ v: 1, t: 'x'.repeat(60_000), a: Array(500).fill(file) })!
    expect(inside.t).toHaveLength(MAX_SEALED_TEXT)
    expect(inside.a).toHaveLength(20)
  })
})
