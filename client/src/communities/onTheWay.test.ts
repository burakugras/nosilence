// SPDX-License-Identifier: AGPL-3.0-only
import { expect, it } from 'vitest'
import { changeDraft, forgetDrafts } from './drafts'
import { onTheWay } from './onTheWay'

/** Whether the browser would ask before closing. */
const asks = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))

// ADR 0206
it('asks before closing while a message is on its way, and not after', async () => {
  expect(asks()).toBe(false)
  let arrived = () => {}
  const sent = onTheWay(new Promise<void>((resolve) => (arrived = resolve)))
  expect(asks()).toBe(true)
  arrived()
  await sent
  await Promise.resolve()
  expect(asks()).toBe(false)

  const failed = onTheWay(Promise.reject(new Error('no')))
  await failed.catch(() => undefined)
  await Promise.resolve()
  expect(asks()).toBe(false)
})

it('asks while a voice message waits somewhere', () => {
  const voice = { blob: new Blob(['x']), type: 'audio/webm', duration: 2, peaks: '' }
  changeDraft('c1', () => ({ voice }))
  expect(asks()).toBe(true)
  changeDraft('c1', () => ({ voice: undefined }))
  expect(asks()).toBe(false)
  changeDraft('c1', () => ({ voice }))
  forgetDrafts()
  expect(asks()).toBe(false)
})
