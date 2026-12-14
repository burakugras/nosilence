// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'

/**
 * A community sound as the app keeps it (ADR 0052, part 2): mono, 24 kHz,
 * 16-bit WAV, at most 5 s, the silence at the start cut, at an even loudness.
 * Made again on the device from the decoded samples, so nothing else the file
 * carried leaves it.
 */

export const RATE = 24_000
export const MAX_SECONDS = 5

/** Below this the start counts as silence. */
const QUIET = 0.01
/** The loudest sample after levelling, and the loudness (RMS) it aims at. */
const PEAK = 0.89
const TARGET_RMS = 0.18

/** Mono samples: from the first sound, at most `MAX_SECONDS`, with a short fade at the end. */
export function trim(samples: Float32Array, rate = RATE): Float32Array {
  let start = 0
  while (start < samples.length && Math.abs(samples[start]) < QUIET) start++
  const end = Math.min(samples.length, start + MAX_SECONDS * rate)
  const out = samples.slice(start, end)
  const fade = Math.min(out.length, Math.round(rate * 0.02))
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade
  return out
}

/** Even loudness: quiet sounds come up, loud ones down; never past `PEAK`. */
export function level(samples: Float32Array): Float32Array {
  let peak = 0
  let sum = 0
  for (const s of samples) {
    peak = Math.max(peak, Math.abs(s))
    sum += s * s
  }
  if (peak === 0) return samples
  const rms = Math.sqrt(sum / samples.length)
  const gain = Math.min(PEAK / peak, TARGET_RMS / rms)
  return samples.map((s) => s * gain)
}

/** 16-bit PCM WAV. */
export function encodeWav(samples: Float32Array, rate = RATE): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i))
  }
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true))
  return buffer
}

/** Decodes any audio file the system can play and makes the app's WAV of it. */
export async function toWav(file: Blob): Promise<{ wav: ArrayBuffer; seconds: number }> {
  const decoded = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(
    await file.arrayBuffer(),
  )
  // Down to one channel at the app's rate: the system resamples while rendering.
  const length = Math.max(1, Math.ceil(decoded.duration * RATE))
  const render = new OfflineAudioContext(1, length, RATE)
  const source = render.createBufferSource()
  source.buffer = decoded
  source.connect(render.destination)
  source.start()
  const mono = (await render.startRendering()).getChannelData(0)
  const samples = level(trim(mono))
  if (samples.length < RATE * 0.05) throw new SoundTooShort(t('soundboard.soundTooShort'))
  return { wav: encodeWav(samples), seconds: samples.length / RATE }
}

/** A sound with nothing to hear: its message is shown as it is. */
export class SoundTooShort extends Error {}
