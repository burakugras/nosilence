// SPDX-License-Identifier: AGPL-3.0-only
// A failure stays in the part it happened in (ADR 0183).
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadVoiceRoom } from '../voice/loadVoiceRoom'
import { DialogGuard, PartGuard } from './Guard'

let broken = true
function Fragile() {
  if (broken) throw new Error('no')
  return <p>fine</p>
}

beforeEach(() => {
  broken = true
  // React says each caught error on the console.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('a part that fails', () => {
  it('leaves the rest, and can be tried again', () => {
    render(
      <>
        <p>beside it</p>
        <PartGuard>
          <Fragile />
        </PartGuard>
      </>,
    )
    expect(screen.getByText('beside it')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('This part could not be shown')
    broken = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.getByText('fine')).toBeInTheDocument()
  })

  it('another page starts afresh', () => {
    const page = (path: string) => (
      <PartGuard resetKey={path}>
        <Fragile />
      </PartGuard>
    )
    const { rerender } = render(page('/a'))
    broken = false
    rerender(page('/a'))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    rerender(page('/b'))
    expect(screen.getByText('fine')).toBeInTheDocument()
  })

  it('a dialog closes', () => {
    const close = vi.fn()
    render(
      <DialogGuard close={close}>
        <Fragile />
      </DialogGuard>,
    )
    expect(close).toHaveBeenCalledTimes(1)
  })
})

describe("the call's code", () => {
  it('is asked for again when it did not come, three times in all', async () => {
    vi.useFakeTimers()
    const VoiceRoom = (() => null) as never
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ VoiceRoom })
    const got = loadVoiceRoom(load)
    await vi.advanceTimersByTimeAsync(500)
    expect((await got).default).toBe(VoiceRoom)
    expect(load).toHaveBeenCalledTimes(2)

    const never = vi.fn().mockRejectedValue(new Error('offline'))
    const failed = expect(loadVoiceRoom(never)).rejects.toThrow('offline')
    await vi.advanceTimersByTimeAsync(3000)
    await failed
    expect(never).toHaveBeenCalledTimes(3)
  })
})
