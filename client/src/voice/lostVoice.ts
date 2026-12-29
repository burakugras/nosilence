// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The voice server is away in the middle of a call (ADR 0186): keep trying
 * for a few minutes, and say so meanwhile, instead of "Voice connected".
 */
import { DisconnectReason, RoomEvent, type ReconnectPolicy, type Room } from 'livekit-client'

/** As long as the voice server's own tokens last after it goes away. */
const GIVE_UP_MS = 5 * 60_000
const DELAYS_MS = [0, 300, 1200, 2700, 4800]
const LATER_MS = 7000
/** Shorter gaps than this are not worth a word. */
const SAID_AFTER_MS = 1500

/** Tries quickly at first, then every few seconds; everyone at their own moment. */
export const patient: ReconnectPolicy = {
  nextRetryDelayInMs: ({ elapsedMs, retryCount }) =>
    elapsedMs > GIVE_UP_MS
      ? null
      : (DELAYS_MS[retryCount] ?? LATER_MS) + (retryCount === 0 ? 0 : Math.random() * 1000),
}

type Events = Pick<Room, 'on' | 'off'>

/** Tells `report` when the connection to the voice server is gone, and when it is back. */
export function watchVoice(room: Events, report: (lost: boolean) => void) {
  let timer: number | undefined
  const gone = () => {
    timer ??= window.setTimeout(() => report(true), SAID_AFTER_MS)
  }
  const back = () => {
    window.clearTimeout(timer)
    timer = undefined
    report(false)
  }
  room.on(RoomEvent.SignalReconnecting, gone)
  room.on(RoomEvent.Reconnecting, gone)
  room.on(RoomEvent.Reconnected, back)
  return () => {
    window.clearTimeout(timer)
    room.off(RoomEvent.SignalReconnecting, gone)
    room.off(RoomEvent.Reconnecting, gone)
    room.off(RoomEvent.Reconnected, back)
  }
}

/** Ended by the user, by a moderator or on another device: nothing broke. */
const MEANT = new Set<DisconnectReason | undefined>([
  DisconnectReason.CLIENT_INITIATED,
  DisconnectReason.DUPLICATE_IDENTITY,
  DisconnectReason.PARTICIPANT_REMOVED,
  DisconnectReason.ROOM_DELETED,
])
export const brokeOff = (reason?: DisconnectReason) => !MEANT.has(reason)
