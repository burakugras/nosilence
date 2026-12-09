// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emitUserEventForTests } from '../gateway/userLive'
import { setBlockedForTests } from '../social/friendsStore'
import { updateSoundSettings } from '../sounds/sounds'

const played = vi.hoisted(() => [] as string[])
vi.mock('./effects', async (real) => ({
  ...(await real<typeof import('./effects')>()),
  playEffect: (id: string) => played.push(id),
  playBuffer: (b: { name: string }) => played.push(b.name),
}))
// A community's own sound (part 2), already loaded; a new one appears on reloading.
const ID = '11111111-2222-3333-4444-555555555555'
const NEW = '66666666-7777-8888-9999-000000000000'
const sound = (id: string, name: string) => ({
  id,
  name,
  emoji: '🎺',
  file: { id, name, type: 'audio/wav', size: 1, key: '', iv: '' },
})
const community = vi.hoisted(() => ({ list: [] as unknown[], reloads: 0 }))
vi.mock('./communitySounds', () => ({
  communitySoundsNow: () => ({ list: community.list, max: 24, loaded: true }),
  prepareCommunitySounds: async () => undefined,
  reloadCommunitySounds: async () => {
    community.reloads++
    community.list = [...community.list, sound(NEW, 'new')]
  },
  soundBuffer: async (s: { name: string }) => ({ name: `buffer ${s.name}`, duration: 1 }),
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
  community.list = [sound(ID, 'horn')]
  community.reloads = 0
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

  it("a community's own sound: by id, loaded once more if new, its emoji on the card", async () => {
    attach()
    expect(decodeSound(encodeSound(`c:${ID}`))).toBe(`c:${ID}`)
    expect(decodeSound(encodeSound('c:nope'))).toBeUndefined()
    await receiveSound(encodeSound(`c:${ID}`), 'ali', 0)
    await vi.runAllTimersAsync()
    expect(played).toEqual(['buffer horn'])
    expect(community.reloads).toBe(0)
    // Added since the call started: the list is loaded again, once.
    await receiveSound(encodeSound(`c:${NEW}`), 'zey', 0)
    await vi.runAllTimersAsync()
    expect(played).toEqual(['buffer horn', 'buffer new'])
    expect(community.reloads).toBe(1)
    // Unknown even then: nothing, and no new load for a while.
    await receiveSound(encodeSound('c:00000000-0000-0000-0000-000000000000'), 'can', 1000)
    expect(community.reloads).toBe(1)
    expect(await playSound(sound(ID, 'horn') as never, 10_000)).toBe(true)
    expect(sent.map((d) => decodeSound(d))).toEqual([`c:${ID}`])
  })
})
