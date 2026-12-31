// SPDX-License-Identifier: AGPL-3.0-only
import { render } from '@testing-library/react'
import { StrictMode, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { noteRoom, useRoomEnd } from './roomEnd'

const rooms: { dispose: ReturnType<typeof vi.fn<() => Promise<void>>> }[] = []
const forgetKeys = vi.fn()
function Call() {
  const [room] = useState(() => {
    const made = { dispose: vi.fn(() => Promise.resolve()) }
    rooms.push(made)
    return noteRoom(made)
  })
  useRoomEnd(room, forgetKeys)
  return null
}
const ended = () => rooms.filter((r) => r.dispose.mock.calls.length === 1).length

describe('the end of a room (ADR 0200)', () => {
  beforeEach(() => {
    rooms.length = 0
    forgetKeys.mockClear()
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  it('goes with its call, not before', () => {
    const { rerender, unmount } = render(<Call />)
    rerender(<Call />)
    vi.runAllTimers()
    expect(ended()).toBe(0)
    expect(forgetKeys).not.toHaveBeenCalled()
    unmount()
    vi.runAllTimers()
    expect(ended()).toBe(1)
    expect(forgetKeys).toHaveBeenCalledOnce()
  })

  it('drawn twice, one room lives and the other goes at once', () => {
    const { unmount } = render(
      <StrictMode>
        <Call />
      </StrictMode>,
    )
    vi.runAllTimers()
    expect(rooms).toHaveLength(2)
    expect(ended()).toBe(1)
    unmount()
    vi.runAllTimers()
    expect(ended()).toBe(2)
  })
})
