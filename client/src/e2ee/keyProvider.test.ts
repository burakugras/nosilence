// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { MlsKeyProvider } from './keyProvider'

describe('MlsKeyProvider', () => {
  it('lets go of every key when the call is over, and takes no more (ADR 0200)', async () => {
    const provider = new MlsKeyProvider()
    await provider.setEpochKey(new Uint8Array(32).fill(1), 1)
    await provider.setEpochKey(new Uint8Array(32).fill(2), 2)
    // What LiveKit holds on to: the same objects.
    const held = provider.getKeys()
    expect(held.map((k) => !!k.key)).toEqual([true, true])

    const late = provider.setEpochKey(new Uint8Array(32).fill(3), 3)
    provider.forgetKeys()
    await late
    await provider.setEpochKey(new Uint8Array(32).fill(4), 4)
    expect(held.some((k) => k.key)).toBe(false)
    expect(provider.getKeys()).toHaveLength(2)
  })
})
