// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  reportSharing,
  resetScreenShare,
  setScreenShareHandler,
  stopWatching,
  toggleScreenShare,
  useScreenShare,
  watchScreen,
} from './screenShare'
import { renderHook, act } from '@testing-library/react'

afterEach(() => resetScreenShare())

describe('screen sharing (ADR 0026)', () => {
  it('asks the call to start, then to stop once it shares', async () => {
    const handler = vi.fn(() => Promise.resolve())
    setScreenShareHandler(handler)
    await toggleScreenShare()
    expect(handler).toHaveBeenLastCalledWith(true)
    reportSharing(true)
    await toggleScreenShare()
    expect(handler).toHaveBeenLastCalledWith(false)
  })

  it('a cancelled picker is no problem; a failure is', async () => {
    const { result } = renderHook(() => useScreenShare())
    const cancel = Object.assign(new Error('cancelled'), { name: 'NotAllowedError' })
    setScreenShareHandler(() => Promise.reject(cancel))
    await act(() => toggleScreenShare())
    expect(result.current.problem).toBeNull()
    setScreenShareHandler(() => Promise.reject(new Error('no')))
    await act(() => toggleScreenShare())
    expect(result.current.problem).toBe('The screen could not be shared.')
  })

  it('watches one screen at a time; the end of the call forgets everything', () => {
    const { result } = renderHook(() => useScreenShare())
    act(() => watchScreen('a'))
    expect(result.current.watching).toBe('a')
    act(() => stopWatching())
    expect(result.current.watching).toBeNull()
    act(() => {
      reportSharing(true)
      watchScreen('b')
      resetScreenShare()
    })
    expect(result.current).toEqual({ sharing: false, sound: false, watching: null, problem: null })
  })
})
