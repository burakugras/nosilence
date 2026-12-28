// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VISION_PATH as SERVED } from '../../vision'
import { BlurError, blurBackground, VISION_PATH } from './backgroundBlur'
import { openCamera } from './openCamera'

vi.mock('./backgroundBlur', async (original) => ({
  ...(await original<typeof import('./backgroundBlur')>()),
  blurBackground: vi.fn(),
}))

const fakeTrack = () => {
  const track = new EventTarget() as EventTarget & { stop: () => void }
  track.stop = vi.fn()
  return track as unknown as MediaStreamTrack
}

describe('opening the camera (ADR 0171)', () => {
  let camera: MediaStreamTrack
  const getUserMedia = vi.fn()
  const wanted = { deviceId: 'cam-1', width: 1280, height: 720 }

  beforeEach(() => {
    camera = fakeTrack()
    getUserMedia.mockReset().mockResolvedValue({ getVideoTracks: () => [camera] })
    vi.mocked(blurBackground).mockReset()
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    })
  })

  it('gives the picture as it is without a blur', async () => {
    const opened = await openCamera({ ...wanted, blur: false })
    expect(opened.track).toBe(camera)
    expect(blurBackground).not.toHaveBeenCalled()
    expect(getUserMedia.mock.calls[0][0].video.deviceId).toEqual({ ideal: 'cam-1' })
    opened.stop()
    expect(camera.stop).toHaveBeenCalled()
  })

  it('gives only the blurred picture with one, and ends both', async () => {
    const blurred = { track: fakeTrack(), stop: vi.fn(async () => {}) }
    vi.mocked(blurBackground).mockResolvedValue(blurred)
    const opened = await openCamera({ ...wanted, blur: true })
    expect(opened.track).toBe(blurred.track)
    const ended = vi.fn()
    opened.onEnded(ended)
    camera.dispatchEvent(new Event('ended'))
    expect(ended).toHaveBeenCalledOnce()
    opened.stop()
    expect(camera.stop).toHaveBeenCalled()
    expect(blurred.stop).toHaveBeenCalled()
  })

  it('fails and closes the camera when the blur cannot start', async () => {
    vi.mocked(blurBackground).mockRejectedValue(new BlurError('no'))
    await expect(openCamera({ ...wanted, blur: true })).rejects.toThrow(BlurError)
    expect(camera.stop).toHaveBeenCalled()
  })
})

it('asks for the vision files where the app serves them, by the version installed', () => {
  const { version } = JSON.parse(
    readFileSync('node_modules/@mediapipe/tasks-vision/package.json', 'utf8'),
  ) as { version: string }
  expect(VISION_PATH).toBe(`vision-${version}`)
  expect(SERVED).toBe(VISION_PATH)
})
