// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The microphone outside a call, for its test and for voice messages: the
 * chosen one, with the noise suppression a call would use. It is never left
 * on: whatever fails on the way closes it (ADR 0206).
 */
import { canFilterNoise, filterNoise, type NoiseFilter } from './noiseFilter'
import { captureFor, type NoiseLevel } from './settings'

export type OpenedMicrophone = {
  /** What is heard, after the suppression. */
  track: MediaStreamTrack
  /** Calls `then` when the microphone is gone (unplugged, or taken back). */
  onEnded: (then: () => void) => void
  stop: () => void
}

export async function openMicrophone(
  deviceId: string,
  noise: NoiseLevel,
  /** Strong suppression could not start: it goes on without. */
  onNoFilter?: () => void,
): Promise<OpenedMicrophone> {
  const level = noise === 'strong' && !canFilterNoise() ? 'standard' : noise
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { ...captureFor(level), deviceId: deviceId ? { exact: deviceId } : undefined },
  })
  const microphone = stream.getAudioTracks()[0]
  let filter: NoiseFilter | undefined
  if (level === 'strong') {
    try {
      filter = await filterNoise(microphone)
    } catch {
      onNoFilter?.()
    }
  }
  return {
    track: filter?.track ?? microphone,
    onEnded: (then) => microphone.addEventListener('ended', then, { once: true }),
    stop: () => {
      microphone.stop()
      void filter?.stop()
    },
  }
}
