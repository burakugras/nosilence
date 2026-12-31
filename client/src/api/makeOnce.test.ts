// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, expect, it, vi } from 'vitest'
import { ApiError } from './http'
import { makeOnce } from './makeOnce'

const numbers: string[] = []
const answers = (answer: () => Promise<string>) => (number: string) => {
  numbers.push(number)
  return answer()
}
const made = answers(() => Promise.resolve('made'))
const lost = answers(() => Promise.reject(new ApiError('no answer', 0)))
const refused = answers(() => Promise.reject(new ApiError('no', 422)))

afterEach(() => {
  numbers.length = 0
  vi.useRealTimers()
})

it('two presses at once, and one after a lost answer, ask with one number (ADR 0198)', async () => {
  await expect(makeOnce(['a', { name: 'x' }], lost)).rejects.toThrow('no answer')
  await Promise.all([makeOnce(['a', { name: 'x' }], made), makeOnce(['a', { name: 'x' }], made)])
  expect(new Set(numbers).size).toBe(1)
  // Answered: the same words again are another one.
  await makeOnce(['a', { name: 'x' }], made)
  expect(new Set(numbers).size).toBe(2)
})

it('other words, a refusal or a long time make another number', async () => {
  vi.useFakeTimers()
  await expect(makeOnce(['b', 1], lost)).rejects.toThrow()
  await expect(makeOnce(['b', 2], refused)).rejects.toThrow()
  await expect(makeOnce(['b', 2], refused)).rejects.toThrow()
  vi.advanceTimersByTime(11 * 60_000)
  await makeOnce(['b', 1], made)
  expect(new Set(numbers).size).toBe(4)
})
