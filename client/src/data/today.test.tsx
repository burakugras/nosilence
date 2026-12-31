// SPDX-License-Identifier: AGPL-3.0-only
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { when } from '../communities/when'
import { groupWhen } from '../communities/groups'
import { deviceZone } from '../communities/events/eventTime'
import { useToday } from './today'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function Sent({ at }: { at: string }) {
  useToday()
  return <p>{when(at)}</p>
}

const at = new Date(2026, 11, 31, 21, 45).toISOString()

test('what says "today" says "yesterday" after midnight, nothing touched', async () => {
  vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 30))
  render(<Sent at={at} />)
  expect(screen.getByText('Today 21:45')).toBeInTheDocument()
  await act(() => vi.advanceTimersByTimeAsync(29_000))
  expect(screen.getByText('Today 21:45')).toBeInTheDocument()
  await act(() => vi.advanceTimersByTimeAsync(2_000))
  expect(screen.getByText('Yesterday 21:45')).toBeInTheDocument()
})

test('a computer that slept over midnight says so when it is looked at', () => {
  vi.setSystemTime(new Date(2026, 11, 31, 22, 0))
  render(<Sent at={at} />)
  vi.setSystemTime(new Date(2027, 0, 1, 9, 0))
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  expect(screen.getByText('Yesterday 21:45')).toBeInTheDocument()
})

test('no timer is left when nothing says a day', () => {
  const { unmount } = render(<Sent at={at} />)
  expect(vi.getTimerCount()).toBe(1)
  unmount()
  expect(vi.getTimerCount()).toBe(0)
})

test('"tomorrow" is the next day, not 24 hours on', () => {
  // In Berlin this day has 25 hours (the zone of the run decides if it bites).
  const now = new Date(2026, 9, 25, 0, 30)
  const start = new Date(2026, 9, 26, 20, 0)
  expect(groupWhen({ starts_at: start.toISOString(), ends_at: null } as never, now.getTime())).toBe(
    'Starts tomorrow at 20:00',
  )
})

test('a device that does not know its time zone gives one the server knows', () => {
  vi.stubGlobal('Intl', {
    ...Intl,
    DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: 'Etc/Unknown' }) }),
  })
  expect(deviceZone()).toBe('UTC')
})
