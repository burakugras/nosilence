// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { Icon } from '../ui/Icon'
import { clock, peaksFromBase64 } from './recorder'

const SPEEDS = [1, 1.5, 2]

// One voice message plays at a time: starting one pauses the other.
let playing: HTMLAudioElement | null = null

/**
 * A voice message (ADR 0046): play and pause, its waveform (a click or the
 * arrow keys move in it), the time and the speed. The sound is downloaded and
 * opened on the first play; `load` gives its local link.
 */
export function VoicePlayer({
  load,
  duration,
  peaks,
  label,
}: {
  load: () => Promise<string>
  duration: number
  peaks: string
  label?: string
}) {
  const { t } = useTranslation()
  const audio = useRef<HTMLAudioElement>(null)
  const [src, setSrc] = useState<string>()
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'failed'>('idle')
  const [at, setAt] = useState(0)
  const [speed, setSpeed] = useState(1)
  const bars = peaksFromBase64(peaks)
  const length = duration > 0 ? duration : 1

  useEffect(() => {
    const el = audio.current
    return () => {
      if (el && playing === el) playing = null
      el?.pause()
    }
  }, [])

  async function ready() {
    const el = audio.current
    if (!el) return undefined
    if (src) return el
    setState('loading')
    try {
      const link = await load()
      el.src = link
      setSrc(link)
      return el
    } catch {
      setState('failed')
      return undefined
    }
  }

  async function toggle() {
    const el = await ready()
    if (!el) return
    if (state === 'playing') return el.pause()
    if (playing && playing !== el) playing.pause()
    playing = el
    el.playbackRate = speed
    if (el.currentTime >= length - 0.05) el.currentTime = 0
    await el.play().catch(() => setState('failed'))
  }

  async function seek(fraction: number) {
    const el = await ready()
    if (!el) return
    const to = Math.min(length, Math.max(0, fraction * length))
    el.currentTime = to
    setAt(to)
  }

  function onBarsClick(e: MouseEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    void seek((e.clientX - box.left) / box.width)
  }

  function onBarsKey(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : 0
    if (!step) return
    e.preventDefault()
    void seek((at + step) / length)
  }

  function nextSpeed() {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
    setSpeed(next)
    if (audio.current) audio.current.playbackRate = next
  }

  const progress = Math.min(1, at / length)
  const on = state === 'playing'
  return (
    <div
      className={on ? 'voice-player playing' : 'voice-player'}
      role="group"
      aria-label={label ?? t('voiceMessages.voiceMessage')}
    >
      <button
        type="button"
        className="voice-play"
        aria-label={on ? t('voiceMessages.pause') : t('voiceMessages.play')}
        disabled={state === 'loading'}
        onClick={() => void toggle()}
      >
        <Icon name={on ? 'pause' : 'play'} />
      </button>
      <div
        className="voice-bars"
        role="slider"
        tabIndex={0}
        aria-label={t('voiceMessages.position')}
        aria-valuemin={0}
        aria-valuemax={Math.round(length)}
        aria-valuenow={Math.round(at)}
        aria-valuetext={t('voiceMessages.of', { value: clock(at), value2: clock(length) })}
        onClick={onBarsClick}
        onKeyDown={onBarsKey}
      >
        {bars.map((b, i) => (
          <span
            key={i}
            className={(i + 0.5) / bars.length <= progress ? 'played' : undefined}
            style={{ height: `${Math.max(12, b * 100)}%` }}
          />
        ))}
      </div>
      <span className="voice-time">
        {state === 'failed' ? t('voiceMessages.couldNotPlay') : clock(on || at > 0 ? at : length)}
      </span>
      <button
        type="button"
        className="voice-speed"
        aria-label={t('voiceMessages.speed', { speed })}
        title={t('voiceMessages.speed2')}
        onClick={nextSpeed}
      >
        {speed}×
      </button>
      <audio
        ref={audio}
        preload="none"
        onPlay={() => setState('playing')}
        onPause={() => setState((s) => (s === 'failed' ? s : 'paused'))}
        onEnded={() => {
          setState('paused')
          setAt(length)
        }}
        onTimeUpdate={(e) => setAt(Math.min(length, e.currentTarget.currentTime))}
        onError={() => src && setState('failed')}
      />
    </div>
  )
}
