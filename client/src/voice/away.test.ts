// SPDX-License-Identifier: AGPL-3.0-only
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CHECK_MS, dismissAwayNote, useMutedForAway, watchAway } from './away'
import { getControls, reportCall, resetControlsForTests, toggleMute } from './callState'
import { updateVoiceSettings } from './settings'

let stop: () => void
beforeEach(() => {
  vi.useFakeTimers()
  resetControlsForTests()
  updateVoiceSettings({ awayAfter: 5 })
  stop = watchAway('me')
})
afterEach(() => {
  stop()
  vi.useRealTimers()
})

const minutes = (n: number) => act(() => vi.advanceTimersByTime(n * 60_000))

describe('away in a call (ADR 0134)', () => {
  it('after the chosen minutes without a sign, the microphone goes off and says why', () => {
    const note = renderHook(() => useMutedForAway())
    minutes(4)
    expect(getControls().muted).toBe(false)
    minutes(1.5)
    expect(getControls()).toEqual({ muted: true, deafened: false, away: true })
    expect(note.result.current).toBe(true)

    // A sign of the user: no longer away, but the microphone stays off.
    act(() => window.dispatchEvent(new Event('keydown')))
    expect(getControls()).toEqual({ muted: true, deafened: false, away: false })
    expect(note.result.current).toBe(true)
    // Turning it on puts the note away.
    act(() => toggleMute())
    expect(note.result.current).toBe(false)
  })

  it('speaking, push-to-talk and the pointer count as signs', () => {
    minutes(4)
    act(() => reportCall({ speaking: ['me'] }))
    minutes(4)
    act(() => reportCall({ speaking: [], talking: true }))
    minutes(4)
    act(() => window.dispatchEvent(new Event('pointermove')))
    minutes(4)
    expect(getControls().muted).toBe(false)
    // Others speaking are not the user.
    act(() => reportCall({ speaking: ['zed'], talking: false }))
    minutes(2)
    expect(getControls().away).toBe(true)
  })

  it('speaking left over from before the microphone went off is no sign', () => {
    act(() => reportCall({ speaking: ['me'] }))
    minutes(5.5)
    expect(getControls().away).toBe(true)
    act(() => reportCall({ talking: false }))
    expect(getControls().away).toBe(true)
    act(() => reportCall({ speaking: [] }))
  })

  it('does nothing when off, or when the microphone is already off', () => {
    updateVoiceSettings({ awayAfter: 0 })
    minutes(60)
    expect(getControls().muted).toBe(false)
    updateVoiceSettings({ awayAfter: 5 })
    act(() => toggleMute())
    minutes(10)
    expect(getControls().away).toBe(false)
  })

  it('the note can be put away; leaving the call clears it', () => {
    const note = renderHook(() => useMutedForAway())
    minutes(5 + CHECK_MS / 60_000)
    expect(note.result.current).toBe(true)
    act(() => dismissAwayNote())
    expect(note.result.current).toBe(false)
  })
})
