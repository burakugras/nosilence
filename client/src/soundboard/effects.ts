// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The built-in sound effects (ADR 0052), synthesised with the Web Audio API
 * like the interaction sounds (ADR 0020): no recordings, nothing to license
 * or download. They have their own output and volume, apart from the
 * interaction sounds.
 */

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
let noiseBuffer: AudioBuffer | undefined

function context() {
  if (typeof AudioContext === 'undefined') return undefined
  if (!ctx) {
    ctx = new AudioContext()
    out = ctx.createGain()
    const limit = ctx.createDynamicsCompressor()
    limit.threshold.value = -10
    limit.ratio.value = 8
    out.connect(limit).connect(ctx.destination)
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  return ctx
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

type Hiss = {
  at: number
  dur: number
  gain: number
  type: BiquadFilterType
  freq: number
  to?: number
  q?: number
  /** Seconds to rise; the rest decays. */
  attack?: number
}

function hiss(c: AudioContext, t0: number, n: Hiss, into: AudioNode) {
  const t = t0 + n.at
  const src = c.createBufferSource()
  src.buffer = noiseBuffer!
  src.loop = true
  const f = c.createBiquadFilter()
  f.type = n.type
  f.Q.value = n.q ?? 1
  f.frequency.setValueAtTime(n.freq, t)
  if (n.to) f.frequency.exponentialRampToValueAtTime(n.to, t + n.dur)
  const env = c.createGain()
  const attack = n.attack ?? 0.005
  env.gain.setValueAtTime(0, t)
  env.gain.linearRampToValueAtTime(n.gain, t + attack)
  env.gain.exponentialRampToValueAtTime(0.0001, t + n.dur)
  src.connect(f).connect(env).connect(into)
  src.start(t, Math.random())
  src.stop(t + n.dur + 0.05)
}

/** A drum hit: a pitch that drops fast and dies away, no sustain. */
function hit(
  c: AudioContext,
  t0: number,
  n: { at: number; freq: number; to: number; decay: number; gain: number },
  into: AudioNode,
) {
  const t = t0 + n.at
  const o = c.createOscillator()
  o.type = 'sine'
  o.frequency.setValueAtTime(n.freq, t)
  o.frequency.exponentialRampToValueAtTime(n.to, t + n.decay * 0.6)
  const env = c.createGain()
  env.gain.setValueAtTime(0, t)
  env.gain.linearRampToValueAtTime(n.gain, t + 0.002)
  env.gain.exponentialRampToValueAtTime(0.0001, t + n.decay)
  o.connect(env).connect(into)
  o.start(t)
  o.stop(t + n.decay + 0.05)
}

/** A crash cymbal: clashing square waves and noise, kept to the high end. */
function cymbal(
  c: AudioContext,
  t0: number,
  at: number,
  decay: number,
  gain: number,
  into: AudioNode,
) {
  const t = t0 + at
  const band = c.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 9000
  band.Q.value = 0.6
  const high = c.createBiquadFilter()
  high.type = 'highpass'
  high.frequency.value = 5000
  const env = c.createGain()
  env.gain.setValueAtTime(0, t)
  env.gain.linearRampToValueAtTime(gain, t + 0.003)
  env.gain.exponentialRampToValueAtTime(gain * 0.35, t + 0.12)
  env.gain.exponentialRampToValueAtTime(0.0001, t + decay)
  band.connect(high).connect(env).connect(into)
  // Inharmonic ratios, as in classic drum machines: no pitch to hear.
  for (const ratio of [2, 3, 4.16, 5.43, 6.79, 8.21]) {
    const o = c.createOscillator()
    o.type = 'square'
    o.frequency.value = 77 * ratio
    const level = c.createGain()
    level.gain.value = 0.35
    o.connect(level).connect(band)
    o.start(t)
    o.stop(t + decay + 0.05)
  }
  hiss(
    c,
    t0,
    { at, dur: decay * 0.9, gain: gain * 0.8, type: 'highpass', freq: 6500, q: 0.4 },
    into,
  )
}

/** The sound of a crowd clapping, made once: a dense pile of short claps. */
function claps(c: AudioContext, seconds: number): AudioBuffer {
  const rate = c.sampleRate
  const buffer = c.createBuffer(1, Math.round(rate * seconds), rate)
  const data = buffer.getChannelData(0)
  // Swells in quickly, holds, and thins out as people stop.
  const density = (x: number) =>
    Math.min(1, x / 0.25) * Math.min(1, Math.max(0, (seconds - x) / 1.1))
  const hands = 26
  for (let h = 0; h < hands; h++) {
    const period = 0.17 + Math.random() * 0.12
    // A clap: noise that dies within a few milliseconds, each hand its own brightness.
    const tau = 0.006 + Math.random() * 0.008
    const smooth = 0.15 + Math.random() * 0.5
    let x = Math.random() * period
    while (x < seconds) {
      if (Math.random() < density(x)) {
        const loud = (0.4 + Math.random() * 0.6) * density(x)
        const start = Math.round(x * rate)
        const len = Math.min(Math.round(tau * 6 * rate), data.length - start)
        let last = 0
        for (let i = 0; i < len; i++) {
          last += smooth * (Math.random() * 2 - 1 - last)
          data[start + i] += loud * last * Math.exp(-i / (tau * rate))
        }
      }
      x += period * (0.85 + Math.random() * 0.3)
    }
  }
  let peak = 0
  for (const v of data) peak = Math.max(peak, Math.abs(v))
  if (peak > 0) for (let i = 0; i < data.length; i++) data[i] /= peak
  return buffer
}

let applauseBuffer: AudioBuffer | undefined

/** A struck bell: inharmonic sine partials that fade at different speeds. */
function bell(
  c: AudioContext,
  t0: number,
  at: number,
  freq: number,
  gain: number,
  into: AudioNode,
) {
  for (const [ratio, level, dur] of [
    [1, 1, 2.2],
    [2.76, 0.45, 1.2],
    [5.4, 0.25, 0.6],
    [8.93, 0.12, 0.35],
  ])
    tone(
      c,
      t0,
      { at, freq: freq * ratio, dur, gain: gain * level, type: 'sine', cutoff: 12000 },
      into,
    )
}

const C4 = 261.63
const semis = (n: number) => C4 * Math.pow(2, n / 12)

const SYNTH: Record<EffectId, (c: AudioContext, t: number, o: AudioNode) => void> = {
  tada(c, t, o) {
    for (const n of [-5, -1, 2])
      tone(c, t, { at: 0, freq: semis(n), dur: 0.16, gain: 0.09, cutoff: 2500 }, o)
    for (const n of [0, 4, 7, 12])
      tone(c, t, { at: 0.2, freq: semis(n), dur: 1.4, gain: 0.08, cutoff: 2800, vibrato: 3 }, o)
  },
  drum(c, t, o) {
    // Ba: snare (a short knock and a burst of rattle).
    hit(c, t, { at: 0, freq: 240, to: 170, decay: 0.12, gain: 0.45 }, o)
    hiss(
      c,
      t,
      { at: 0, dur: 0.16, gain: 0.35, type: 'bandpass', freq: 3200, q: 0.7, attack: 0.001 },
      o,
    )
    // Dum: a tom.
    hit(c, t, { at: 0.18, freq: 150, to: 95, decay: 0.32, gain: 0.6 }, o)
    hiss(c, t, { at: 0.18, dur: 0.06, gain: 0.12, type: 'lowpass', freq: 1500, attack: 0.001 }, o)
    // Tss: kick and crash together.
    hit(c, t, { at: 0.5, freq: 130, to: 45, decay: 0.4, gain: 0.7 }, o)
    cymbal(c, t, 0.5, 1.8, 0.3, o)
  },
  applause(c, t, o) {
    applauseBuffer ??= claps(c, 2.8)
    const src = c.createBufferSource()
    src.buffer = applauseBuffer
    // Hands sound papery: little below 500 Hz or far above 6 kHz.
    const low = c.createBiquadFilter()
    low.type = 'highpass'
    low.frequency.value = 500
    const high = c.createBiquadFilter()
    high.type = 'lowpass'
    high.frequency.value = 6000
    high.Q.value = 0.5
    const level = c.createGain()
    level.gain.value = 0.55
    src.connect(low).connect(high).connect(level).connect(o)
    src.start(t)
    // Under the claps, the wash of a room full of them.
    hiss(
      c,
      t,
      { at: 0, dur: 2.8, gain: 0.05, type: 'bandpass', freq: 2000, q: 0.5, attack: 0.3 },
      o,
    )
  },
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
  boing(c, t, o) {
    tone(
      c,
      t,
      { at: 0, freq: 110, to: 520, glide: 0.12, dur: 0.18, gain: 0.25, type: 'sine', cutoff: 6000 },
      o,
    )
    tone(
      c,
      t,
      {
        at: 0.12,
        freq: 520,
        to: 180,
        glide: 0.6,
        dur: 0.7,
        gain: 0.2,
        type: 'triangle',
        cutoff: 5000,
        vibrato: 40,
      },
      o,
    )
  },
  ding(c, t, o) {
    bell(c, t, 0, 1046.5, 0.18, o)
  },
  crickets(c, t, o) {
    for (let group = 0; group < 4; group++)
      for (let k = 0; k < 3; k++)
        tone(
          c,
          t,
          {
            at: group * 0.6 + k * 0.07 + (group % 2) * 0.12,
            freq: 4400 + (group % 2) * 300,
            dur: 0.05,
            gain: 0.05,
            type: 'sine',
            cutoff: 12000,
          },
          o,
        )
  },
  whoosh(c, t, o) {
    hiss(
      c,
      t,
      { at: 0, dur: 0.9, gain: 0.35, type: 'bandpass', freq: 250, to: 3500, q: 2, attack: 0.45 },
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
    SYNTH[id](c, c.currentTime + 0.05, into)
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
