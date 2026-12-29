// SPDX-License-Identifier: AGPL-3.0-only
import { DisconnectReason, RoomEvent, type Room } from 'livekit-client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { brokeOff, patient, watchVoice } from './lostVoice'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

function room() {
  const listeners = new Map<string, () => void>()
  return {
    on: (event: string, l: () => void) => listeners.set(event, l),
    off: (event: string) => listeners.delete(event),
    fire: (event: RoomEvent) => listeners.get(event)?.(),
    listeners,
  }
}

it('tries for five minutes, not for ever', () => {
  const next = (retryCount: number, elapsedMs: number) =>
    patient.nextRetryDelayInMs({ retryCount, elapsedMs })
  expect(next(0, 0)).toBe(0)
  expect(next(40, 280_000)).toBeGreaterThanOrEqual(7000)
  expect(next(40, 280_000)).toBeLessThanOrEqual(8000)
  expect(next(44, 301_000)).toBeNull()
})

it('says that the voice server is gone, but not for a blink', () => {
  const r = room()
  const said: boolean[] = []
  const stop = watchVoice(r as unknown as Room, (lost) => said.push(lost))
  r.fire(RoomEvent.SignalReconnecting)
  vi.advanceTimersByTime(1000)
  r.fire(RoomEvent.Reconnected)
  vi.advanceTimersByTime(5000)
  expect(said).toEqual([false])
  // The signal goes, then the sound too: one gap.
  r.fire(RoomEvent.SignalReconnecting)
  vi.advanceTimersByTime(1000)
  r.fire(RoomEvent.Reconnecting)
  vi.advanceTimersByTime(600)
  expect(said).toEqual([false, true])
  r.fire(RoomEvent.Reconnected)
  expect(said).toEqual([false, true, false])
  r.fire(RoomEvent.Reconnecting)
  stop()
  vi.advanceTimersByTime(5000)
  expect(said).toHaveLength(3)
  expect(r.listeners.size).toBe(0)
})

it('knows leaving from breaking off', () => {
  expect(brokeOff(DisconnectReason.CLIENT_INITIATED)).toBe(false)
  expect(brokeOff(DisconnectReason.PARTICIPANT_REMOVED)).toBe(false)
  expect(brokeOff(DisconnectReason.SIGNAL_CLOSE)).toBe(true)
  expect(brokeOff(undefined)).toBe(true)
})
