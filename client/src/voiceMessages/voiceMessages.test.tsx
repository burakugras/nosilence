// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isVoice } from '../attachments/files'
import {
  BARS,
  clock,
  peaksFromBase64,
  peaksToBase64,
  recordingType,
  waveform,
  type Recorder,
  type Recording,
} from './recorder'
import { VoicePlayer } from './VoicePlayer'
import { VoiceRecorder } from './VoiceRecorder'

const peaks = peaksToBase64(new Uint8Array(BARS).fill(128))

beforeEach(() => {
  // jsdom has no media playback.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    this.dispatchEvent(new Event('play'))
    return Promise.resolve()
  })
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    this.dispatchEvent(new Event('pause'))
  })
  URL.createObjectURL = vi.fn(() => 'blob:rec')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => vi.restoreAllMocks())

describe('recording helpers (ADR 0046)', () => {
  it('makes a waveform of the loudest moments, scaled to the loudest', () => {
    const levels = [0, 0, 0.5, 0.5, 0.125, 0.125, 0, 0]
    expect([...waveform(levels, 4)]).toEqual([0, 255, 128, 0])
    expect(waveform([], 4)).toEqual(new Uint8Array(4))
    const bytes = waveform(Array.from({ length: 300 }, (_, i) => i / 300))
    expect(bytes).toHaveLength(BARS)
    expect(peaksFromBase64(peaksToBase64(bytes))).toHaveLength(BARS)
    expect(peaksFromBase64('not base64!')).toEqual([])
  })

  it('writes the time as a clock and picks Opus', () => {
    expect(clock(7.9)).toBe('0:07')
    expect(clock(179)).toBe('2:59')
    expect(recordingType((t) => t === 'audio/ogg;codecs=opus')).toBe('audio/ogg;codecs=opus')
    expect(recordingType(() => true)).toBe('audio/webm;codecs=opus')
  })

  it('a voice message is a sound with a length and a waveform, not any sound file', () => {
    expect(isVoice({ type: 'audio/webm', duration: 3, peaks })).toBe(true)
    expect(isVoice({ type: 'audio/mpeg' })).toBe(false)
    expect(isVoice({ type: 'image/png', duration: 3, peaks })).toBe(false)
  })
})

describe('the player', () => {
  it('opens the sound on the first play only, pauses, and changes speed', async () => {
    const load = vi.fn(async () => 'blob:voice')
    render(<VoicePlayer load={load} duration={12} peaks={peaks} />)
    expect(screen.getByText('0:12')).toBeInTheDocument()
    expect(
      screen.getByRole('group', { name: 'Voice message' }).querySelectorAll('.voice-bars span'),
    ).toHaveLength(BARS)

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Play' })))
    expect(load).toHaveBeenCalledTimes(1)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Pause' })))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Play' })))
    expect(load).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Speed 1×' }))
    expect(screen.getByRole('button', { name: 'Speed 1.5×' })).toBeInTheDocument()
    expect(document.querySelector('audio')!.playbackRate).toBe(1.5)

    const slider = screen.getByRole('slider', { name: 'Position' })
    await act(async () => fireEvent.keyDown(slider, { key: 'ArrowRight' }))
    expect(slider).toHaveAttribute('aria-valuenow', '5')
  })

  it('says so when the sound cannot be opened', async () => {
    render(<VoicePlayer load={() => Promise.reject(new Error('x'))} duration={3} peaks={peaks} />)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Play' })))
    expect(screen.getByText('Could not play')).toBeInTheDocument()
  })
})

describe('the recorder', () => {
  const recording: Recording = {
    blob: new Blob(['x'], { type: 'audio/webm' }),
    type: 'audio/webm',
    duration: 4.2,
    peaks,
  }
  const fake = (): Recorder => ({
    level: () => 0.5,
    elapsed: () => 4.2,
    stop: vi.fn(async () => recording),
    cancel: vi.fn(),
  })

  it('records, stops, lets the user listen, and sends', async () => {
    const r = fake()
    const onSend = vi.fn()
    render(<VoiceRecorder onSend={onSend} onClose={() => {}} start={async () => r} />)
    await act(async () => {})
    expect(screen.getByRole('timer', { name: 'Recording time' })).toHaveTextContent('/ 3:00')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Stop recording' })))
    expect(screen.getByRole('group', { name: 'Your recording' })).toHaveTextContent('0:04')
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(onSend).toHaveBeenCalledWith(recording)
    expect(r.cancel).not.toHaveBeenCalled()
  })

  it('stops by itself at the limit', async () => {
    const r = fake()
    let limit = () => {}
    render(
      <VoiceRecorder
        onSend={() => {}}
        onClose={() => {}}
        start={async (onLimit) => {
          limit = onLimit
          return r
        }}
      />,
    )
    await act(async () => {})
    await act(async () => limit())
    expect(r.stop).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument()
  })

  it('keeps what was said when the user goes elsewhere, and has it again (ADR 0206)', async () => {
    const r = fake()
    const kept = vi.fn()
    const first = render(
      <VoiceRecorder
        onSend={() => {}}
        onClose={() => {}}
        onRecorded={kept}
        start={async () => r}
      />,
    )
    await act(async () => {})
    first.unmount()
    await act(async () => {})
    expect(r.cancel).not.toHaveBeenCalled()
    expect(kept).toHaveBeenCalledWith(recording)

    const start = vi.fn()
    const onClose = vi.fn()
    render(<VoiceRecorder recorded={recording} onSend={() => {}} onClose={onClose} start={start} />)
    expect(screen.getByRole('group', { name: 'Your recording' })).toBeInTheDocument()
    expect(start).not.toHaveBeenCalled()
    // Escape closes what is open elsewhere; it does not throw this away.
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('does not keep a slip of a second, nor what was cancelled', async () => {
    const kept = vi.fn()
    for (const [seconds, cancel] of [
      [0.4, false],
      [4, true],
    ] as const) {
      const r = { ...fake(), elapsed: () => seconds }
      const { unmount } = render(
        <VoiceRecorder
          onSend={() => {}}
          onClose={() => {}}
          onRecorded={kept}
          start={async () => r}
        />,
      )
      await act(async () => {})
      if (cancel) fireEvent.click(screen.getByRole('button', { name: 'Cancel recording' }))
      unmount()
      expect(r.cancel).toHaveBeenCalled()
    }
    expect(kept).not.toHaveBeenCalled()
  })

  it('cancels with the bin or Escape, and says when the microphone is refused', async () => {
    const r = fake()
    const onClose = vi.fn()
    const { unmount } = render(
      <VoiceRecorder onSend={() => {}} onClose={onClose} start={async () => r} />,
    )
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Cancel recording' }))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
    unmount()
    expect(r.cancel).toHaveBeenCalled()

    render(
      <VoiceRecorder
        onSend={() => {}}
        onClose={() => {}}
        start={() => Promise.reject(new Error('denied'))}
      />,
    )
    await act(async () => {})
    expect(screen.getByRole('alert')).toHaveTextContent('The microphone could not be opened')
  })
})
