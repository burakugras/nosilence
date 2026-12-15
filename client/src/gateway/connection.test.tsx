// SPDX-License-Identifier: AGPL-3.0-only
import { act, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConnectionNotice } from '../layout/ConnectionNotice'
import { forgetConnection, GRACE_MS, noteOnline, noteSocket, useConnectionBack } from './connection'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  act(() => forgetConnection())
  vi.useRealTimers()
})

describe('the connection notice (ADR 0101)', () => {
  it('says nothing before the first connection, or for a short drop', () => {
    render(<ConnectionNotice />)
    act(() => noteSocket(false))
    act(() => vi.advanceTimersByTime(GRACE_MS * 2))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()

    act(() => noteSocket(true))
    act(() => noteSocket(false))
    act(() => vi.advanceTimersByTime(GRACE_MS / 2))
    act(() => noteSocket(true))
    act(() => vi.advanceTimersByTime(GRACE_MS * 2))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('says it is reconnecting, or offline, and goes at once when back', () => {
    render(<ConnectionNotice />)
    act(() => noteSocket(true))
    act(() => noteSocket(false))
    act(() => vi.advanceTimersByTime(GRACE_MS))
    expect(screen.getByRole('status')).toHaveTextContent('Reconnecting…')
    // The page is marked, so statuses show as unknown (ADR 0102).
    expect(document.documentElement.dataset.connection).toBe('lost')

    act(() => noteOnline(false))
    act(() => vi.advanceTimersByTime(0))
    expect(screen.getByRole('status')).toHaveTextContent('You are offline.')

    act(() => {
      noteOnline(true)
      noteSocket(true)
    })
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(document.documentElement.dataset.connection).toBeUndefined()
  })

  it('tells a screen when the connection is back', () => {
    const back = vi.fn()
    renderHook(() => useConnectionBack(back))
    act(() => noteSocket(true))
    act(() => noteSocket(false))
    expect(back).not.toHaveBeenCalled()
    act(() => noteSocket(true))
    expect(back).toHaveBeenCalledTimes(1)
  })
})
