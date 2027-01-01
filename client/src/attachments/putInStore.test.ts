// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { putInStore, STALLED_MS } from './files'

class FakeRequest {
  static last: FakeRequest
  upload: { onprogress?: () => void } = {}
  onloadend?: () => void
  status = 0
  open = vi.fn()
  send = vi.fn()
  constructor() {
    FakeRequest.last = this
  }
  abort() {
    this.onloadend?.()
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('XMLHttpRequest', FakeRequest)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// ADR 0206: a request on a dead connection hung for good, and with it the
// composer and every message after.
it('gives up an upload on which nothing moves, not a slow one', async () => {
  const ended = vi.fn()
  const put = putInStore('http://store/x', new ArrayBuffer(8)).catch(ended)
  for (let i = 0; i < 5; i++) {
    await vi.advanceTimersByTimeAsync(STALLED_MS - 1000)
    FakeRequest.last.upload.onprogress!()
  }
  expect(ended).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(STALLED_MS)
  await put
  expect(ended).toHaveBeenCalled()
})

it('is done when the store took it, and fails when it did not', async () => {
  for (const [status, fine] of [
    [200, true],
    [403, false],
  ] as const) {
    const put = putInStore('http://store/x', new ArrayBuffer(8)).then(
      () => true,
      () => false,
    )
    FakeRequest.last.status = status
    FakeRequest.last.onloadend!()
    expect(await put).toBe(fine)
  }
})
