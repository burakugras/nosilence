// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Opens the camera, with a blurred background if the user wants one (ADR
 * 0171). With it, what is given out is only the blurred picture: whoever gets
 * it (the call, the preview) never holds the camera's own.
 */
import { blurBackground, type Blurred } from './backgroundBlur'

export type OpenedCamera = {
  track: MediaStreamTrack
  blur: boolean
  /** The camera went away by itself (unplugged). */
  onEnded: (then: () => void) => void
  stop: () => void
}

export async function openCamera({
  deviceId,
  exact = false,
  width,
  height,
  blur,
  onSlow,
}: {
  deviceId: string
  /** Only this camera, not another in its place. */
  exact?: boolean
  width: number
  height: number
  blur: boolean
  onSlow?: () => void
}): Promise<OpenedCamera> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: {
      deviceId: deviceId ? (exact ? { exact: deviceId } : { ideal: deviceId }) : undefined,
      width: { ideal: width },
      height: { ideal: height },
      frameRate: { ideal: 30 },
    },
  })
  const camera = stream.getVideoTracks()[0]
  let blurred: Blurred | undefined
  if (blur) {
    try {
      blurred = await blurBackground(camera, onSlow)
    } catch (e) {
      camera.stop()
      throw e
    }
  }
  return {
    track: blurred?.track ?? camera,
    blur,
    onEnded: (then) => camera.addEventListener('ended', then, { once: true }),
    stop: () => {
      camera.stop()
      void blurred?.stop()
    },
  }
}
