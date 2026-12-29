// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from 'vitest'
import { memoryStore, unlessRefused, type KeyStore, type SavedKeys } from './keyStore'

const keys: SavedKeys = { secret: Uint8Array.of(1), publicKey: Uint8Array.of(2) }

const failing = (error: unknown): KeyStore => {
  const no = () => Promise.reject(error)
  return { get: vi.fn(no), put: vi.fn(no), remove: vi.fn(no) }
}

describe('keys on a device', () => {
  // `refuses` also looks at whether there is an IndexedDB; jsdom has none.
  const withDb = () => vi.stubGlobal('indexedDB', {})

  it('stay in memory when the browser refuses to keep anything', async () => {
    withDb()
    const refusing = failing(new DOMException('denied', 'SecurityError'))
    const store = unlessRefused(refusing)
    expect(await store.get('u')).toBeUndefined()
    await store.put('u', keys)
    expect(await store.get('u')).toEqual(keys)
    // Asked once: it does not come back half way.
    expect(refusing.put).not.toHaveBeenCalled()
  })

  it('are not taken for gone when the store fails once', async () => {
    withDb()
    const store = unlessRefused(failing(new DOMException('disk', 'UnknownError')))
    await expect(store.get('u')).rejects.toThrow('disk')
  })

  it('go to the usual store otherwise', async () => {
    const usual = memoryStore()
    await unlessRefused(usual).put('u', keys)
    expect(await usual.get('u')).toEqual(keys)
  })
})
