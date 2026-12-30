// SPDX-License-Identifier: AGPL-3.0-only
import { RoomEvent, TrackEvent, type LocalAudioTrack, type Room } from 'livekit-client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { resetCallState, subscribeCall, type CallState } from './callState'
import { guardMicrophone } from './lostMicrophone'
import { updateVoiceSettings } from './settings'

function emitter() {
  const listeners = new Map<string, () => void>()
  return {
    on: (event: string, l: () => void) => void listeners.set(event, l),
    off: (event: string) => void listeners.delete(event),
    fire: (event: string) => listeners.get(event)?.(),
    listeners,
  }
}

/** A microphone and room that act as LiveKit's do; `devices` are plugged in. */
function call(devices: string[]) {
  let using = devices[0]
  let there = true
  const mic = {
    ...emitter(),
    isMuted: false,
    mediaStreamTrack: {} as MediaStreamTrack,
    getProcessor: () => undefined,
    getDeviceId: async () => using,
    mute: vi.fn(async () => {
      if (mic.isMuted) return
      mic.isMuted = true
      mic.fire(TrackEvent.Muted)
    }),
    unmute: vi.fn(async () => {
      if (!mic.isMuted) return
      if (!there) {
        if (!devices.includes(using)) throw new DOMException('none', 'NotFoundError')
        there = true
        mic.fire(TrackEvent.Restarted)
      }
      mic.isMuted = false
    }),
  }
  const room = {
    ...emitter(),
    switchActiveDevice: vi.fn(async (_kind: string, id: string) => {
      using = id === 'default' ? (devices[0] ?? 'default') : id
      return true
    }),
  }
  vi.stubGlobal('navigator', {
    mediaDevices: {
      enumerateDevices: async () =>
        devices.map((deviceId) => ({ kind: 'audioinput', deviceId }) as MediaDeviceInfo),
    },
  })
  const pull = () => {
    devices.length = 0
    there = false
    mic.fire(TrackEvent.Ended)
    // As LiveKit does when it finds no other one.
    if (!mic.isMuted) void mic.mute()
  }
  const plug = async (...ids: string[]) => {
    devices.push(...ids)
    room.fire(RoomEvent.MediaDevicesChanged)
    await settled()
  }
  const guard = guardMicrophone(room as unknown as Room, mic as unknown as LocalAudioTrack)
  return { mic, room, guard, pull, plug }
}

const settled = () => new Promise((r) => setTimeout(r, 0))
let said: CallState['micLost'][]
let stop: () => void

beforeEach(() => {
  resetCallState()
  said = []
  stop = subscribeCall((s) => said.push(s.micLost))
})
afterEach(() => {
  stop()
  vi.unstubAllGlobals()
  updateVoiceSettings({ microphoneId: '' })
})

it('says that the only microphone is gone, and opens it when it is back', async () => {
  const c = call(['a'])
  c.guard.open(true)
  await settled()
  c.pull()
  expect(said.at(-1)).toBe(true)
  await c.plug('a')
  expect(said.at(-1)).toBe(false)
  expect(c.mic.isMuted).toBe(false)
})

it('opens nothing for someone who is muted', async () => {
  const c = call(['a'])
  c.guard.open(true)
  await settled()
  c.pull()
  c.guard.open(false)
  await c.plug('a')
  expect(said.at(-1)).toBe(false)
  expect(c.mic.isMuted).toBe(true)
})

it('gone while muted: said when they want to talk', async () => {
  const c = call(['a'])
  c.guard.open(false)
  c.pull()
  expect(said).toEqual([])
  c.guard.open(true)
  await settled()
  expect(said.at(-1)).toBe(true)
})

it('takes another microphone when the one it was set to is gone', async () => {
  const c = call(['a'])
  c.guard.open(false)
  c.pull()
  await c.plug('b')
  c.guard.open(true)
  await settled()
  expect(c.mic.isMuted).toBe(false)
  expect(said.at(-1)).toBe(false)
})

it('goes back to the chosen microphone when it is there again', async () => {
  updateVoiceSettings({ microphoneId: 'headset' })
  const c = call(['webcam'])
  c.guard.open(true)
  await c.plug('headset')
  expect(c.room.switchActiveDevice).toHaveBeenCalledWith('audioinput', 'headset')
})

it('says nothing after the call', async () => {
  const c = call(['a'])
  c.guard.open(true)
  c.guard.stop()
  c.pull()
  c.guard.open(true)
  await settled()
  expect(said).toEqual([])
  expect(c.mic.listeners.size + c.room.listeners.size).toBe(0)
})
