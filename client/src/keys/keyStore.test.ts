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
    const usual = memoryStore()
    await usual.put('u', keys)
    const get = usual.get
    usual.get = vi.fn(get).mockRejectedValueOnce(new DOMException('disk', 'UnknownError'))
    expect(await unlessRefused(usual).get('u')).toEqual(keys)
  })

  it('a store that keeps failing is passed by, and nothing is written over it (ADR 0201)', async () => {
    withDb()
    const broken = failing(new DOMException('disk', 'UnknownError'))
    const store = unlessRefused(broken)
    expect(await store.get('u')).toBeUndefined()
    await store.put('u', keys)
    expect(await store.get('u')).toEqual(keys)
    expect(broken.put).not.toHaveBeenCalled()
    // Signing out still tries to take them off the disk.
    await store.remove('u')
    expect(broken.remove).toHaveBeenCalledWith('u')
    expect(await store.get('u')).toBeUndefined()
  })

  it('a store that never answers does not hold the app up (ADR 0201)', async () => {
    withDb()
    vi.useFakeTimers()
    const usual = { ...memoryStore(), get: vi.fn(() => new Promise<never>(() => {})) }
    const got = unlessRefused(usual).get('u')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await got).toBeUndefined()
    vi.useRealTimers()
  })

  it('go to the usual store otherwise', async () => {
    const usual = memoryStore()
    await unlessRefused(usual).put('u', keys)
    expect(await usual.get('u')).toEqual(keys)
  })
})
