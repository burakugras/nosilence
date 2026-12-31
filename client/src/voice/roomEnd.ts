// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect } from 'react'

type Disposable = { dispose: () => Promise<void> }

/** Rooms made while drawing which no call on screen has taken (yet). */
const untaken = new Set<Disposable>()

/** Notes a room as made: one never taken goes when another is. */
export function noteRoom<T extends Disposable>(room: T): T {
  untaken.add(room)
  return room
}

const dispose = (room: Disposable) => void room.dispose().catch(() => undefined)

/**
 * The room goes with its call (ADR 0200). Leaving only disconnects it: its
 * encryption worker, and the call's keys in it, would stay until the app
 * closes. A moment later rather than at once, since React may take the call
 * off and put the same one back (StrictMode), and a disposed room is over.
 */
export function useRoomEnd(room: Disposable, forgetKeys: () => void) {
  useEffect(() => {
    clearTimeout(ending.get(room))
    ending.delete(room)
    untaken.delete(room)
    // React may draw a call twice, or start and give up: that room has no end of its own.
    untaken.forEach(dispose)
    untaken.clear()
    return () => {
      ending.set(
        room,
        window.setTimeout(() => {
          dispose(room)
          forgetKeys()
        }),
      )
    }
  }, [room, forgetKeys])
}

const ending = new WeakMap<Disposable, number>()
