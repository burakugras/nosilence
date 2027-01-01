// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it, vi } from 'vitest'
import { updateVoiceSettings } from '../voice/settings'
import { startRecording } from './recorder'

class Track extends EventTarget {
  stop = vi.fn()
}
class FakeRecorder {
  static isTypeSupported = () => true
  state = 'inactive'
  ondataavailable?: (e: { data: Blob }) => void
  onstop?: () => void
  start() {
    this.state = 'recording'
  }
  stop() {
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['x']) })
    this.onstop?.()
  }
}
class FakeContext {
  createAnalyser = () => ({ fftSize: 0, getFloatTimeDomainData: () => undefined })
  createMediaStreamSource = () => ({ connect: () => undefined })
  close = async () => undefined
}

function devices(track: Track, context: unknown = FakeContext) {
  updateVoiceSettings({ noise: 'standard' })
  vi.stubGlobal('MediaStream', class {})
  vi.stubGlobal('MediaRecorder', FakeRecorder)
  vi.stubGlobal('AudioContext', context)
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: async () => ({ getAudioTracks: () => [track] }) },
  })
}
afterEach(() => vi.unstubAllGlobals())

describe('recording (ADR 0206)', () => {
  it('lets go of the microphone when recording cannot start', async () => {
    const track = new Track()
    devices(
      track,
      class {
        constructor() {
          throw new Error('too many')
        }
      },
    )
    await expect(startRecording(() => {})).rejects.toThrow()
    expect(track.stop).toHaveBeenCalled()
  })

  it('ends when the microphone is gone, with what was said until then', async () => {
    const track = new Track()
    devices(track)
    const ended = vi.fn()
    const recorder = await startRecording(ended)
    track.dispatchEvent(new Event('ended'))
    expect(ended).toHaveBeenCalledTimes(1)
    expect((await recorder.stop()).blob.size).toBeGreaterThan(0)
  })
})
