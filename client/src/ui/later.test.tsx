// SPDX-License-Identifier: AGPL-3.0-only
// Parts that come after the start (ADR 0187).
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PartGuard } from './Guard'
import { loadCode } from '../loadCode'
import { fetchTheRest, later } from './later'

const Hello = ({ name }: { name: string }) => <p>Hello {name}</p>
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('code is asked for again when it did not come, three times in all', async () => {
  const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue('code')
  const got = loadCode(load)
  await vi.advanceTimersByTimeAsync(500)
  expect(await got).toBe('code')
  expect(load).toHaveBeenCalledTimes(2)

  const never = vi.fn().mockRejectedValue(new Error('offline'))
  const failed = expect(loadCode(never)).rejects.toThrow('offline')
  await vi.advanceTimersByTimeAsync(3000)
  await failed
  expect(never).toHaveBeenCalledTimes(3)
})

it('something stands in its place until it comes; afterwards it is there at once', async () => {
  const load = vi.fn(() => Promise.resolve(Hello))
  const Part = later(load)
  const { unmount } = render(<Part name="you" instead={<p>coming</p>} />)
  expect(screen.getByText('coming')).toBeInTheDocument()
  await pass(0)
  expect(screen.getByText('Hello you')).toBeInTheDocument()
  unmount()
  render(<Part name="again" instead={<p>coming</p>} />)
  expect(screen.getByText('Hello again')).toBeInTheDocument()
  expect(load).toHaveBeenCalledTimes(1)
})

it('fetched in a quiet moment, it needs no waiting', async () => {
  const Part = later(() => Promise.resolve(Hello))
  await act(async () => {
    void fetchTheRest()
    await vi.advanceTimersByTimeAsync(10_000)
  })
  render(<Part name="you" />)
  expect(screen.getByText('Hello you')).toBeInTheDocument()
})

it('one that cannot be had says so, and comes with another try', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  let offline = true
  const Part = later(() =>
    offline ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(Hello),
  )
  render(
    <PartGuard>
      <Part name="you" />
    </PartGuard>,
  )
  await pass(3000)
  expect(screen.getByRole('alert')).toBeInTheDocument()
  offline = false
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await pass(0)
  expect(screen.getByText('Hello you')).toBeInTheDocument()
})
