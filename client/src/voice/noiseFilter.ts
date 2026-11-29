// SPDX-License-Identifier: AGPL-3.0-only
/**
 * "Strong" noise suppression (ADR 0024): the microphone through RNNoise, a
 * small neural network that runs on this device (WebAssembly in an audio
 * worklet). The sound is cleaned before it is encrypted and sent; nothing
 * leaves the device for it.
 */
import type { AudioProcessorOptions, Track, TrackProcessor } from 'livekit-client'
import workletUrl from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url'
import wasmUrl from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url'
import simdUrl from '@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url'

/** Audio worklets and WebAssembly: what the filter needs from the browser. */
export const canFilterNoise = () =>
  typeof AudioWorkletNode !== 'undefined' && typeof WebAssembly !== 'undefined'

type Library = {
  Node: typeof import('@sapphi-red/web-noise-suppressor').RnnoiseWorkletNode
  wasm: ArrayBuffer
}

// Loaded on first use: the package defines its node class at import time,
// which needs AudioWorkletNode, and most calls never use it.
let library: Promise<Library> | undefined

function loadLibrary(): Promise<Library> {
  library ??= import('@sapphi-red/web-noise-suppressor').then(async (m) => ({
    Node: m.RnnoiseWorkletNode,
    wasm: await m.loadRnnoise({ url: wasmUrl, simdUrl }),
  }))
  // A failed download is tried again next time.
  library.catch(() => (library = undefined))
  return library
}

export type NoiseFilter = {
  /** The cleaned sound. */
  track: MediaStreamTrack
  stop: () => Promise<void>
}

/**
 * `input` through RNNoise. In its own audio context at 48 kHz, the only rate
 * RNNoise works at (the browser converts the microphone to it).
 */
export async function filterNoise(input: MediaStreamTrack): Promise<NoiseFilter> {
  const { Node, wasm } = await loadLibrary()
  const context = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' })
  try {
    await context.audioWorklet.addModule(workletUrl)
    const source = context.createMediaStreamSource(new MediaStream([input]))
    const node = new Node(context, { maxChannels: 1, wasmBinary: wasm })
    // One channel in and out: a stereo microphone is mixed down first.
    node.channelCount = 1
    node.channelCountMode = 'explicit'
    const output = context.createMediaStreamDestination()
    output.channelCount = 1
    source.connect(node).connect(output)
    if (context.state === 'suspended') await context.resume().catch(() => undefined)
    const track = output.stream.getAudioTracks()[0]
    return {
      track,
      stop: async () => {
        source.disconnect()
        node.destroy()
        node.disconnect()
        track.stop()
        await context.close().catch(() => undefined)
      },
    }
  } catch (error) {
    await context.close().catch(() => undefined)
    throw error
  }
}

/**
 * The filter as a LiveKit track processor: LiveKit sends `processedTrack` and
 * rebuilds it when the microphone changes. Mute still works, because muting
 * silences the microphone itself.
 */
export class NoiseFilterProcessor implements TrackProcessor<
  Track.Kind.Audio,
  AudioProcessorOptions
> {
  name = 'nosilence-rnnoise'
  processedTrack?: MediaStreamTrack
  private filter?: NoiseFilter

  async init({ track }: AudioProcessorOptions) {
    await this.build(track)
  }

  async restart({ track }: AudioProcessorOptions) {
    await this.destroy()
    await this.build(track)
  }

  async destroy() {
    const filter = this.filter
    this.filter = undefined
    this.processedTrack = undefined
    await filter?.stop()
  }

  private async build(track: MediaStreamTrack) {
    this.filter = await filterNoise(track)
    this.processedTrack = this.filter.track
  }
}
