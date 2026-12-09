// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emitUserEventForTests } from '../gateway/userLive'
import { setBlockedForTests } from '../social/friendsStore'
import { updateSoundSettings } from '../sounds/sounds'

const played = vi.hoisted(() => [] as string[])
vi.mock('./effects', async (real) => ({
  ...(await real<typeof import('./effects')>()),
  playEffect: (id: string) => played.push(id),
}))

const {
  attachSoundboard,
  decodeSound,
  encodeSound,
  playSound,
  receiveSound,
  resetSoundboardForTests,
} = await import('./soundboard')
const sent: Uint8Array[] = []
const attach = (allowed = true) =>
  attachSoundboard(
    { communityId: 'c1', selfId: 'me', send: async (d) => void sent.push(d) },
    allowed,
  )

beforeEach(() => {
  vi.useFakeTimers()
  resetSoundboardForTests()
  played.length = 0
  sent.length = 0
  setBlockedForTests([])
  updateSoundSettings({ effects: true, effectsVolume: 0.5 })
})
afterEach(() => vi.useRealTimers())

describe('sound effects', () => {
  it('a message names a known effect, and nothing else', () => {
    expect(decodeSound(encodeSound('tada'))).toBe('tada')
    expect(decodeSound(encodeSound('nope'))).toBeUndefined()
    expect(decodeSound(new TextEncoder().encode('{"v":2,"sound":"tada"}'))).toBeUndefined()
    expect(decodeSound(new TextEncoder().encode('not json'))).toBeUndefined()
  })

  it('playing sends one message, plays here, and waits before the next', async () => {
    attach()
    expect(await playSound('ding', 1000)).toBe(true)
    expect(sent.map((d) => decodeSound(d))).toEqual(['ding'])
    expect(played).toEqual(['ding'])
    expect(await playSound('tada', 2000)).toBe(false)
    expect(await playSound('tada', 4100)).toBe(true)
    expect(sent).toHaveLength(2)
  })

  it('one effect from a person every few seconds, two at once at most', () => {
    attach()
    receiveSound(encodeSound('ding'), 'ali', 0)
    receiveSound(encodeSound('tada'), 'ali', 1000)
    expect(played).toEqual(['ding'])
    receiveSound(encodeSound('boing'), 'zey', 1000)
    receiveSound(encodeSound('drum'), 'can', 1100)
    expect(played).toEqual(['ding', 'boing'])
    vi.advanceTimersByTime(3100)
    receiveSound(encodeSound('drum'), 'can', 5000)
    expect(played).toEqual(['ding', 'boing', 'drum'])
  })

  it('not from people the user blocked, nor with effects off for oneself', () => {
    attach()
    setBlockedForTests(['ali'])
    receiveSound(encodeSound('ding'), 'ali', 0)
    expect(played).toEqual([])
    updateSoundSettings({ effects: false })
    receiveSound(encodeSound('ding'), 'zey', 0)
    expect(played).toEqual([])
  })

  it('the community turns them off and on during the call', async () => {
    attach()
    emitUserEventForTests('sound_effects_changed', { community_id: 'c1', sound_effects: false })
    receiveSound(encodeSound('ding'), 'ali', 0)
    expect(await playSound('ding', 0)).toBe(false)
    emitUserEventForTests('sound_effects_changed', { community_id: 'other', sound_effects: true })
    expect(await playSound('ding', 0)).toBe(false)
    emitUserEventForTests('sound_effects_changed', { community_id: 'c1', sound_effects: true })
    receiveSound(encodeSound('ding'), 'ali', 0)
    expect(played).toEqual(['ding'])
  })

  it('a call in a community with effects off neither sends nor hears them', async () => {
    attach(false)
    receiveSound(encodeSound('ding'), 'ali', 0)
    expect(await playSound('ding', 0)).toBe(false)
    expect(played).toEqual([])
    expect(sent).toEqual([])
  })
})
