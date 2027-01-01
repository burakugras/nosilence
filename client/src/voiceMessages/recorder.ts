// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Recording a voice message (ADR 0046): the microphone of the voice settings,
 * with their noise suppression (RNNoise under Strong), as Opus at 32 kbit/s,
 * at most three minutes. While it records, the level is measured for the
 * meter, and kept to draw the waveform the message carries.
 */
import { openMicrophone, type OpenedMicrophone } from '../voice/openMicrophone'
import { getVoiceSettings } from '../voice/settings'

export const MAX_SECONDS = 180
/** Bars in a waveform. */
export const BARS = 48

export type Recording = {
  blob: Blob
  type: string
  /** Seconds. */
  duration: number
  /** BARS levels 0-255, base64. */
  peaks: string
}

export type Recorder = {
  /** The level now, 0-1, for the meter. */
  level: () => number
  /** Seconds recorded so far. */
  elapsed: () => number
  stop: () => Promise<Recording>
  cancel: () => void
}

/** The first format this browser records in: Opus in WebM (Chromium, Firefox) or Ogg. */
export function recordingType(
  supported: (type: string) => boolean = (t) =>
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t),
) {
  return (
    ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find(supported) ?? 'audio/webm'
  )
}

/** Levels measured while recording, made into BARS bars (the loudest of each stretch). */
export function waveform(levels: number[], bars = BARS): Uint8Array {
  const out = new Uint8Array(bars)
  if (levels.length === 0) return out
  const peak = Math.max(...levels, 0.0001)
  for (let i = 0; i < bars; i++) {
    const from = Math.floor((i * levels.length) / bars)
    const to = Math.max(from + 1, Math.floor(((i + 1) * levels.length) / bars))
    const loudest = Math.max(...levels.slice(from, to))
    // Quiet speech still shows: scaled to the loudest moment, then a soft curve.
    out[i] = Math.round(Math.sqrt(loudest / peak) * 255)
  }
  return out
}

export const peaksToBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))

export function peaksFromBase64(s: string): number[] {
  try {
    return [...atob(s)].map((c) => c.charCodeAt(0) / 255)
  } catch {
    return []
  }
}

/** "0:07", "2:59". */
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * Opens the microphone and starts recording. `onEnd` is called when it ends by
 * itself: at three minutes, or because the microphone is gone; what was said
 * until then is there to stop and send (ADR 0206).
 */
export async function startRecording(onEnd: () => void): Promise<Recorder> {
  const { microphoneId, noise } = getVoiceSettings()
  const microphone = await openMicrophone(microphoneId, noise)
  try {
    return recordFrom(microphone, onEnd)
  } catch (e) {
    microphone.stop()
    throw e
  }
}

function recordFrom(microphone: OpenedMicrophone, onEnd: () => void): Recorder {
  const { track } = microphone
  const type = recordingType()
  const recorder = new MediaRecorder(new MediaStream([track]), {
    mimeType: type,
    audioBitsPerSecond: 32_000,
  })
  const context = new AudioContext()
  const analyser = context.createAnalyser()
  analyser.fftSize = 1024
  context.createMediaStreamSource(new MediaStream([track])).connect(analyser)
  const samples = new Float32Array(analyser.fftSize)
  const levels: number[] = []
  let now = 0
  const measure = window.setInterval(() => {
    analyser.getFloatTimeDomainData(samples)
    let sum = 0
    for (const v of samples) sum += v * v
    now = Math.sqrt(sum / samples.length)
    levels.push(now)
  }, 50)

  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data)
  const started = performance.now()
  recorder.onerror = onEnd
  microphone.onEnded(onEnd)
  const limit = window.setTimeout(onEnd, MAX_SECONDS * 1000)

  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    window.clearInterval(measure)
    window.clearTimeout(limit)
    void context.close().catch(() => undefined)
    microphone.stop()
  }
  const elapsed = () => Math.min(MAX_SECONDS, (performance.now() - started) / 1000)

  try {
    recorder.start(250)
  } catch (e) {
    close()
    throw e
  }

  return {
    level: () => Math.min(1, now * 4),
    elapsed,
    stop: () =>
      new Promise<Recording>((resolve, reject) => {
        const duration = elapsed()
        recorder.onstop = () => {
          close()
          const blob = new Blob(chunks, { type: type.split(';')[0] })
          if (blob.size === 0) return reject(new Error('nothing recorded'))
          resolve({
            blob,
            type: blob.type,
            duration: Math.round(duration * 10) / 10,
            peaks: peaksToBase64(waveform(levels)),
          })
        }
        recorder.onerror = () => {
          close()
          reject(new Error('recording failed'))
        }
        if (recorder.state === 'inactive') recorder.onstop(new Event('stop'))
        else recorder.stop()
      }),
    cancel: () => {
      recorder.onstop = null
      if (recorder.state !== 'inactive') recorder.stop()
      close()
    },
  }
}
