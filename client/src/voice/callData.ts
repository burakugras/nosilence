// SPDX-License-Identifier: AGPL-3.0-only
import { RoomEvent, type Room } from 'livekit-client'

/**
 * The call's data messages (sound effects, clips, videos, the whiteboard,
 * lines on a stream) all come in here (ADR 0204). The call's server says who
 * sent each, and one person may send only so many: a changed app that sends
 * without end costs the others nothing. Someone drawing sends 20 a second.
 */
export const PACE = 80
/** At once: a whole board comes in many pieces. */
export const BURST = 600

type Allowance = { left: number; at: number }

/** Whether each person's next message is still within their pace. */
export function paceOf(now: () => number = () => performance.now()) {
  const people = new Map<string, Allowance>()
  return {
    allows(from: string) {
      const at = now()
      const had = people.get(from)
      const left = had ? Math.min(BURST, had.left + ((at - had.at) / 1000) * PACE) : BURST
      people.set(from, { left: left < 1 ? left : left - 1, at })
      return left >= 1
    },
  }
}

const paces = new WeakMap<Room, ReturnType<typeof paceOf>>()

/** Gives `receive` the messages on `topic`; returns what stops it. */
export function onCallData(
  room: Room,
  topic: string,
  receive: (data: Uint8Array, from: string) => void,
) {
  // One pace for all topics of a call. Someone who leaves and comes back
  // keeps theirs.
  let pace = paces.get(room)
  if (!pace) paces.set(room, (pace = paceOf()))
  const onData = (
    data: Uint8Array,
    participant?: { identity: string },
    _kind?: unknown,
    of?: string,
  ) => {
    if (of === topic && participant && pace.allows(participant.identity))
      receive(data, participant.identity)
  }
  room.on(RoomEvent.DataReceived, onData)
  return () => {
    room.off(RoomEvent.DataReceived, onData)
  }
}
