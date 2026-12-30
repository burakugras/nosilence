// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { request } from '../api/http'
import { isTimedOut } from '../communities/timeouts'
import { reminderChoices } from '../reminders/times'
import { noteServerTime, resetClockForTests, serverNow } from './clock'

const TRUE = Date.parse('2026-12-30T12:00:00Z')
const HOUR = 3_600_000

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  resetClockForTests()
})

const answer = () =>
  request('/api/me', {
    fetchFn: () =>
      Promise.resolve(new Response('{}', { headers: { date: new Date(TRUE).toUTCString() } })),
  })

it.each([2, -2])('a clock %i hours off: the time is the server’s (ADR 0193)', async (hours) => {
  vi.setSystemTime(TRUE + hours * HOUR)
  await answer()
  expect(Math.abs(serverNow() - TRUE)).toBeLessThan(1000)
  // Timed out for five more minutes, whatever this computer thinks.
  const until = (ms: number) => ({ timed_out_until: new Date(TRUE + ms).toISOString() })
  expect(isTimedOut(until(300_000))).toBe(true)
  expect(isTimedOut(until(-300_000))).toBe(false)
  const inAnHour = reminderChoices().find((c) => c.key === 'hour1')!
  expect(Math.abs(inAnHour.at.getTime() - TRUE - HOUR)).toBeLessThan(61_000)
})

it('a second or two is no difference; a slow answer or none says nothing', () => {
  vi.setSystemTime(TRUE + 2000)
  noteServerTime(new Date(TRUE).toUTCString(), TRUE + 1900)
  expect(serverNow()).toBe(TRUE + 2000)
  noteServerTime(new Date(TRUE - HOUR).toUTCString(), TRUE - 20_000)
  noteServerTime(null, TRUE)
  noteServerTime('nonsense', TRUE)
  expect(serverNow()).toBe(TRUE + 2000)
})
