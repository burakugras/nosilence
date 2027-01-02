// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { soon } from './soon'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('does it once for several calls close together', () => {
  const what = vi.fn()
  const s = soon(what, 300, 2000)
  s.call()
  vi.advanceTimersByTime(200)
  s.call()
  vi.advanceTimersByTime(299)
  expect(what).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(what).toHaveBeenCalledTimes(1)
})

it('is not put off for good by a steady stream', () => {
  const what = vi.fn()
  const s = soon(what, 300, 2000)
  for (let i = 0; i < 60; i++) {
    s.call()
    vi.advanceTimersByTime(100)
  }
  expect(what.mock.calls.length).toBeGreaterThanOrEqual(2)
})

it('can be called off', () => {
  const what = vi.fn()
  const s = soon(what, 300, 2000)
  s.call()
  s.cancel()
  vi.advanceTimersByTime(5000)
  expect(what).not.toHaveBeenCalled()
})
