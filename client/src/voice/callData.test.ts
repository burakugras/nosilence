// SPDX-License-Identifier: AGPL-3.0-only
import { expect, it } from 'vitest'
import type { Room } from 'livekit-client'
import { BURST, onCallData, PACE, paceOf } from './callData'

it('one person may send so many; the others are heard as before (ADR 0204)', () => {
  let now = 0
  const pace = paceOf(() => now)
  const heard = (from: string, n: number) =>
    Array.from({ length: n }, () => pace.allows(from)).filter(Boolean).length
  expect(heard('eve', BURST * 3)).toBe(BURST)
  expect(heard('ann', 100)).toBe(100)
  now = 1000
  expect(heard('eve', BURST)).toBe(PACE)
  // Drawing for a long time stays below it.
  for (let i = 0; i < 2000; i++) {
    now += 50
    expect(pace.allows('ann')).toBe(true)
  }
})

it('gives each topic its own messages, and one pace to them all', () => {
  const on: ((...a: unknown[]) => void)[] = []
  const room = {
    on: (_: unknown, f: never) => on.push(f),
    off: (_: unknown, f: never) => on.splice(on.indexOf(f), 1),
  } as unknown as Room
  const got: string[] = []
  const stop = onCallData(room, 'a', (_, from) => got.push(`a ${from}`))
  onCallData(room, 'b', (_, from) => got.push(`b ${from}`))
  const send = (topic: string, from?: string) =>
    [...on].forEach((f) => f(new Uint8Array(), from && { identity: from }, 0, topic))
  send('a', 'ann')
  send('b', 'ann')
  send('c', 'ann')
  send('a')
  expect(got).toEqual(['a ann', 'b ann'])
  for (let i = 0; i < BURST; i++) send('a', 'ann')
  expect(got).toHaveLength(BURST)
  send('b', 'bob')
  expect(got.at(-1)).toBe('b bob')
  stop()
  expect(on).toHaveLength(1)
})
