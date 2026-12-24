// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Clips (ADR 0138, Burak's choices): while in a call, the last 30 seconds of
 * what the user hears (the others at the volumes they chose, the stream they
 * watch) and their own microphone, mixed to one channel, are kept on this
 * device only. Saving one writes them as a WAV file and tells the others in
 * the call that someone saved a clip. Nothing is recorded anywhere else, and
 * nothing is kept after the call.
 */
import { useSyncExternalStore } from 'react'
import { t } from '../i18n'
import { encodeWav } from '../soundboard/wav'
import { download } from '../ui/download'
import { toast } from '../ui/toasts'
import workletUrl from './clipTap.worklet.js?url'

export const CLIP_SECONDS = 30
export const CLIP_TOPIC = 'nosilence.clip'
/** The file's rate: speech and game sound stay clear at half of 48 kHz. */
export const CLIP_RATE = 24_000

/** A sound to keep: a person, the stream, the user's microphone. */
export type ClipSource = { id: string; track: MediaStreamTrack; gain: number }

type Running = {
  context: AudioContext
  mixer: GainNode
  inputs: Map<string, { trackId: string; source: MediaStreamAudioSourceNode; gain: GainNode }>
  ring: Float32Array
  /** Where the next sample goes, and how many were ever written. */
  at: number
  written: number
}

let running: Running | undefined
let starting: Promise<Running | undefined> | undefined
let wanted: ClipSource[] = []
const listeners = new Set<() => void>()
let ready = false

function setReady(next: boolean) {
  if (ready === next) return
  ready = next
  listeners.forEach((l) => l())
}

/** Whether clips can be saved now (the call's sound is being kept). */
export const clipsReady = () => ready

/** The same, for a view. */
export const useClipsReady = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => ready,
  )

export const canClip = () =>
  typeof AudioContext !== 'undefined' && typeof AudioWorkletNode !== 'undefined'

/** Starts keeping the call's sound (joining a call). */
export function startClips() {
  if (running || starting || !canClip()) return
  starting = (async () => {
    const context = new AudioContext({ latencyHint: 'playback' })
    try {
      await context.audioWorklet.addModule(workletUrl)
      const tap = new AudioWorkletNode(context, 'nosilence-clip-tap', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
        channelCountMode: 'explicit',
      })
      const mixer = context.createGain()
      // The tap must be pulled to run: into the speakers, at no volume.
      const silent = context.createGain()
      silent.gain.value = 0
      mixer.connect(tap).connect(silent).connect(context.destination)
      const r: Running = {
        context,
        mixer,
        inputs: new Map(),
        ring: new Float32Array(Math.ceil(CLIP_SECONDS * context.sampleRate)),
        at: 0,
        written: 0,
      }
      tap.port.onmessage = (e: MessageEvent<Float32Array>) => keep(r, e.data)
      if (context.state === 'suspended') await context.resume().catch(() => undefined)
      return r
    } catch {
      void context.close().catch(() => undefined)
      return undefined
    }
  })()
  void starting.then((r) => {
    starting = undefined
    if (!r) return
    running = r
    apply()
    setReady(true)
  })
}

/** Stops and forgets everything kept (leaving the call). */
export function stopClips() {
  const r = running
  running = undefined
  wanted = []
  setReady(false)
  if (r) void r.context.close().catch(() => undefined)
  // One still starting stops as soon as it has.
  void starting?.then((late) => {
    if (late && late !== running) void late.context.close().catch(() => undefined)
  })
}

function keep(r: Running, piece: Float32Array) {
  const { ring } = r
  for (let i = 0; i < piece.length; i++) {
    ring[r.at] = piece[i]
    r.at = (r.at + 1) % ring.length
  }
  r.written += piece.length
}

/** The sounds to keep now; the mix follows the call as people come and go. */
export function setClipSources(sources: ClipSource[]) {
  wanted = sources
  apply()
}

function apply() {
  const r = running
  if (!r) return
  const want = new Map(wanted.map((s) => [s.id, s]))
  for (const [id, input] of r.inputs) {
    const s = want.get(id)
    if (!s || s.track.id !== input.trackId || s.track.readyState === 'ended') {
      input.source.disconnect()
      input.gain.disconnect()
      r.inputs.delete(id)
    }
  }
  for (const s of wanted) {
    if (s.track.readyState === 'ended') continue
    let input = r.inputs.get(s.id)
    if (!input) {
      const source = r.context.createMediaStreamSource(new MediaStream([s.track]))
      const gain = r.context.createGain()
      source.connect(gain).connect(r.mixer)
      input = { trackId: s.track.id, source, gain }
      r.inputs.set(s.id, input)
    }
    input.gain.gain.value = s.gain
  }
}

/** The kept sound, oldest first, at the context's rate; null before any. */
export function takeClip(): { samples: Float32Array; rate: number } | null {
  const r = running
  if (!r || r.written === 0) return null
  const { ring } = r
  const n = Math.min(r.written, ring.length)
  const out = new Float32Array(n)
  const start = (r.at - n + ring.length) % ring.length
  for (let i = 0; i < n; i++) out[i] = ring[(start + i) % ring.length]
  return { samples: out, rate: r.context.sampleRate }
}

/** Samples at `from` Hz made `to` Hz (averaging, so nothing folds back). */
export function resample(samples: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return samples
  const ratio = from / to
  const out = new Float32Array(Math.floor(samples.length / ratio))
  for (let i = 0; i < out.length; i++) {
    const a = Math.floor(i * ratio)
    const b = Math.min(samples.length, Math.floor((i + 1) * ratio))
    let sum = 0
    for (let j = a; j < b; j++) sum += samples[j]
    out[i] = b > a ? sum / (b - a) : (samples[a] ?? 0)
  }
  return out
}

/** Keeps the loudest sample under clipping: a mix of loud voices can pass 1. */
export function soften(samples: Float32Array): Float32Array {
  let peak = 0
  for (const s of samples) peak = Math.max(peak, Math.abs(s))
  if (peak <= 0.98) return samples
  const k = 0.98 / peak
  return samples.map((s) => s * k)
}

/** The clip's file name: "Clip 2026-12-25 21.30.wav" (local time). */
export function clipName(label: string, at = new Date()) {
  const two = (n: number) => String(n).padStart(2, '0')
  const day = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`
  return `${label} ${day} ${two(at.getHours())}.${two(at.getMinutes())}.wav`
}

// The call's data messages, to tell the others a clip was saved.
let sendNotice: ((data: Uint8Array<ArrayBuffer>) => Promise<void>) | undefined

/** The call connects the notice to its data messages; returns what detaches it. */
export function attachClipNotice(send: (data: Uint8Array<ArrayBuffer>) => Promise<void>) {
  sendNotice = send
  return () => {
    if (sendNotice === send) sendNotice = undefined
  }
}

/** Whether a message on the clips' topic says someone saved one. */
export function isClipNotice(data: Uint8Array) {
  try {
    const m = JSON.parse(new TextDecoder().decode(data)) as { v?: unknown; t?: unknown }
    return m?.v === 1 && m.t === 'saved'
  } catch {
    return false
  }
}

/**
 * Saves the last 30 seconds (or what there is) as a WAV file and tells the
 * others in the call. False when there is nothing to save yet.
 */
export function saveClip(): boolean {
  const kept = takeClip()
  if (!kept) {
    toast(t('voice.nothingToClipYet'))
    return false
  }
  const samples = soften(resample(kept.samples, kept.rate, CLIP_RATE))
  download(
    new Blob([encodeWav(samples, CLIP_RATE)], { type: 'audio/wav' }),
    clipName(t('voice.clip')),
  )
  const seconds = Math.max(1, Math.round(samples.length / CLIP_RATE))
  toast(t('voice.clipSaved', { count: seconds }))
  void sendNotice?.(new TextEncoder().encode(JSON.stringify({ v: 1, t: 'saved' }))).catch(
    () => undefined,
  )
  return true
}

/** Tests: what is kept, written straight in. */
export function keepForTests(samples: Float32Array, rate = 48_000) {
  running = {
    context: { sampleRate: rate, close: () => Promise.resolve() } as unknown as AudioContext,
    mixer: undefined as unknown as GainNode,
    inputs: new Map(),
    ring: new Float32Array(Math.ceil(CLIP_SECONDS * rate)),
    at: 0,
    written: 0,
  }
  keep(running, samples)
}
