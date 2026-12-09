// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The built-in sound effects (ADR 0052). Most are short recordings in the
 * public domain (CC0; see THIRD-PARTY-NOTICES.md), shipped with the app and
 * fetched the first time they play. Air horn, Sad trombone and Dun dun dun,
 * which have no such recording, are synthesised with the Web Audio API like
 * the interaction sounds (ADR 0020). They have their own output and volume,
 * apart from the interaction sounds.
 */
import applauseUrl from './sounds/applause.wav?url'
import boingUrl from './sounds/boing.wav?url'
import cricketsUrl from './sounds/crickets.wav?url'
import dingUrl from './sounds/ding.wav?url'
import drumUrl from './sounds/drum.wav?url'
import tadaUrl from './sounds/tada.wav?url'
import whooshUrl from './sounds/whoosh.wav?url'

export type EffectId =
  | 'tada'
  | 'drum'
  | 'applause'
  | 'airhorn'
  | 'trombone'
  | 'boing'
  | 'ding'
  | 'crickets'
  | 'whoosh'
  | 'suspense'

export type Effect = { id: EffectId; emoji: string; name: string }

/** In the order the grid shows them. Emoji from Unicode 11 or earlier (Windows 10). */
export const EFFECTS: Effect[] = [
  { id: 'tada', emoji: '🎉', name: 'Ta-da' },
  { id: 'drum', emoji: '🥁', name: 'Ba dum tss' },
  { id: 'applause', emoji: '👏', name: 'Applause' },
  { id: 'airhorn', emoji: '📯', name: 'Air horn' },
  { id: 'trombone', emoji: '🎺', name: 'Sad trombone' },
  { id: 'boing', emoji: '🦘', name: 'Boing' },
  { id: 'ding', emoji: '🔔', name: 'Ding' },
  { id: 'crickets', emoji: '🦗', name: 'Crickets' },
  { id: 'whoosh', emoji: '💨', name: 'Whoosh' },
  { id: 'suspense', emoji: '😱', name: 'Dun dun dun' },
]

export const effectById = (id: string) => EFFECTS.find((e) => e.id === id)

/** The longest a built-in effect lasts, in seconds (they are all shorter). */
export const LONGEST = 3

let ctx: AudioContext | undefined
let out: GainNode | undefined

function context() {
  if (typeof AudioContext === 'undefined') return undefined
  if (!ctx) {
    ctx = new AudioContext()
    out = ctx.createGain()
    const limit = ctx.createDynamicsCompressor()
    limit.threshold.value = -10
    limit.ratio.value = 8
    out.connect(limit).connect(ctx.destination)
  }
  return ctx
}

/** The effects that are recordings, and where the app keeps them. */
const RECORDED: Partial<Record<EffectId, string>> = {
  tada: tadaUrl,
  drum: drumUrl,
  applause: applauseUrl,
  boing: boingUrl,
  ding: dingUrl,
  crickets: cricketsUrl,
  whoosh: whooshUrl,
}

const recordings = new Map<EffectId, Promise<AudioBuffer | undefined>>()

/** A recording, fetched and decoded once (undefined if that fails; tried again next time). */
function recording(c: AudioContext, id: EffectId, url: string) {
  let buffer = recordings.get(id)
  if (!buffer) {
    buffer = fetch(url)
      .then((r) => r.arrayBuffer())
      .then((data) => c.decodeAudioData(data))
      .catch(() => {
        recordings.delete(id)
        return undefined
      })
    recordings.set(id, buffer)
  }
  return buffer
}

type Tone = {
  at: number
  freq: number
  to?: number
  glide?: number
  dur: number
  gain: number
  type?: OscillatorType
  /** Low-pass cutoff (Hz); a second value wobbles it ("wah"). */
  cutoff?: number
  wah?: number
  vibrato?: number
}

function tone(c: AudioContext, t0: number, n: Tone, into: AudioNode) {
  const t = t0 + n.at
  const o = c.createOscillator()
  o.type = n.type ?? 'sawtooth'
  o.frequency.setValueAtTime(n.freq, t)
  if (n.to) o.frequency.exponentialRampToValueAtTime(n.to, t + (n.glide ?? n.dur))
  if (n.vibrato) {
    const lfo = c.createOscillator()
    const depth = c.createGain()
    lfo.frequency.value = 6
    depth.gain.value = n.vibrato
    lfo.connect(depth).connect(o.frequency)
    lfo.start(t + 0.15)
    lfo.stop(t + n.dur)
  }
  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.setValueAtTime(n.cutoff ?? 3000, t)
  if (n.wah) {
    lp.frequency.setValueAtTime(n.cutoff ?? 600, t)
    lp.frequency.linearRampToValueAtTime(n.wah, t + n.dur * 0.4)
    lp.frequency.linearRampToValueAtTime(n.cutoff ?? 600, t + n.dur)
  }
  const env = c.createGain()
  env.gain.setValueAtTime(0, t)
  env.gain.linearRampToValueAtTime(n.gain, t + 0.02)
  env.gain.setValueAtTime(n.gain, t + Math.max(0.03, n.dur - 0.12))
  env.gain.exponentialRampToValueAtTime(0.0001, t + n.dur)
  o.connect(lp).connect(env).connect(into)
  o.start(t)
  o.stop(t + n.dur + 0.05)
}

const C4 = 261.63
const semis = (n: number) => C4 * Math.pow(2, n / 12)

type Synth = (c: AudioContext, t: number, o: AudioNode) => void

const SYNTH: Partial<Record<EffectId, Synth>> = {
  airhorn(c, t, o) {
    for (const [at, dur] of [
      [0, 0.22],
      [0.3, 0.22],
      [0.6, 1.0],
    ])
      for (const f of [466, 587, 698])
        tone(c, t, { at, freq: f * 0.98, to: f, glide: 0.05, dur, gain: 0.06, cutoff: 4000 }, o)
  },
  trombone(c, t, o) {
    const notes = [-2, -3, -4]
    notes.forEach((n, i) =>
      tone(
        c,
        t,
        { at: i * 0.42, freq: semis(n - 12), dur: 0.38, gain: 0.16, cutoff: 500, wah: 1400 },
        o,
      ),
    )
    tone(
      c,
      t,
      {
        at: 1.26,
        freq: semis(-5 - 12),
        to: semis(-6 - 12),
        glide: 1.2,
        dur: 1.4,
        gain: 0.16,
        cutoff: 500,
        wah: 1200,
        vibrato: 4,
      },
      o,
    )
  },
  suspense(c, t, o) {
    for (const [at, n, dur] of [
      [0, 2, 0.32],
      [0.45, 2, 0.32],
      [0.9, -1, 1.6],
    ]) {
      tone(
        c,
        t,
        { at, freq: semis(n - 24), dur, gain: 0.2, cutoff: 900, vibrato: dur > 1 ? 2 : 0 },
        o,
      )
      tone(c, t, { at, freq: semis(n - 12), dur, gain: 0.08, cutoff: 1400 }, o)
    }
  },
}

/** Plays an effect at `volume` (0 to 1). Nothing where audio is unavailable. */
export function playEffect(id: EffectId, volume: number) {
  if (volume <= 0) return
  const c = context()
  if (!c) return
  const start = () => {
    const into = c.createGain()
    into.gain.value = volume
    into.connect(out!)
    const url = RECORDED[id]
    if (url)
      void recording(c, id, url).then((buffer) => {
        if (!buffer) return
        const source = c.createBufferSource()
        source.buffer = buffer
        source.connect(into)
        source.start(c.currentTime + 0.02)
      })
    else SYNTH[id]?.(c, c.currentTime + 0.05, into)
  }
  if (c.state === 'running') start()
  else
    void c
      .resume()
      .then(start)
      .catch(() => undefined)
}

/** Decodes a community sound (ADR 0052, part 2) for playing; undefined without audio. */
export async function decodeForPlaying(data: ArrayBuffer): Promise<AudioBuffer | undefined> {
  const c = context()
  return c ? c.decodeAudioData(data) : undefined
}

/** Plays a decoded community sound at `volume` (0 to 1). */
export function playBuffer(buffer: AudioBuffer, volume: number) {
  if (volume <= 0) return
  const c = context()
  if (!c) return
  const start = () => {
    const source = c.createBufferSource()
    source.buffer = buffer
    const gain = c.createGain()
    gain.gain.value = volume
    source.connect(gain).connect(out!)
    source.start(c.currentTime + 0.02)
  }
  if (c.state === 'running') start()
  else
    void c
      .resume()
      .then(start)
      .catch(() => undefined)
}
