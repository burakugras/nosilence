// SPDX-License-Identifier: AGPL-3.0-only
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AttachmentMeta } from './files'
import { useOpened } from './useOpened'

const open = vi.fn<(meta: AttachmentMeta) => Promise<string>>()
vi.mock('./files', async (original) => ({
  ...(await original<typeof import('./files')>()),
  openWhileShown: (meta: AttachmentMeta) => ({ link: open(meta), release: () => {} }),
}))
beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  open.mockReset()
})

const meta: AttachmentMeta = {
  id: 'f1',
  name: 'a.webp',
  type: 'image/webp',
  size: 1,
  key: '',
  iv: '',
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

it('a picture the store did not give for being away comes by itself (ADR 0186)', async () => {
  open.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  open.mockRejectedValueOnce(new Error('download failed', { cause: 503 }))
  open.mockResolvedValue('blob:1')
  const { result } = renderHook(() => useOpened(meta, true))
  await pass(0)
  expect(result.current).toEqual({ src: undefined, failed: true })
  await pass(2500)
  expect(open).toHaveBeenCalledTimes(2)
  expect(result.current.failed).toBe(true)
  await pass(6500)
  expect(result.current).toEqual({ src: 'blob:1', failed: false })
  await pass(120_000)
  expect(open).toHaveBeenCalledTimes(3)
})

it('one that is not there is not asked for again, nor one no longer shown', async () => {
  open.mockRejectedValue(new Error('download failed', { cause: 404 }))
  const gone = renderHook(() => useOpened(meta, true))
  await pass(120_000)
  expect(open).toHaveBeenCalledTimes(1)
  expect(gone.result.current.failed).toBe(true)
  open.mockRejectedValue(new TypeError('Failed to fetch'))
  const away = renderHook(() => useOpened(meta, true))
  await pass(0)
  away.unmount()
  await pass(120_000)
  expect(open).toHaveBeenCalledTimes(2)
})
