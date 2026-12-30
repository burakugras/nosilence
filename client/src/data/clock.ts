// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The time as the server has it (ADR 0193). A computer's clock can be minutes
 * or hours off; compared with the server's times ("timed out until", "remind me
 * at") that let people write who may not, and set reminders hours late. Every
 * answer of the server says its time: the difference is kept from there.
 *
 * For what is told to the server or comes from it. What only measures here
 * ("three seconds ago") uses the device's own clock.
 */

// The answer says whole seconds, and took a while: less is no difference.
const SMALL_MS = 5000
/** An answer that took longer says too little about when it was given. */
const SLOW_MS = 10_000

let ahead = 0

/** From an answer's `Date`, asked for and here at these times (the device's). */
export function noteServerTime(date: string | null, asked: number, here = Date.now()) {
  const at = date ? Date.parse(date) : NaN
  if (Number.isNaN(at) || here < asked || here - asked > SLOW_MS) return
  const off = at + 500 - (asked + here) / 2
  ahead = Math.abs(off) < SMALL_MS ? 0 : off
}

export const serverNow = () => Date.now() + ahead
export const serverDate = () => new Date(serverNow())

/** Tests. */
export function resetClockForTests() {
  ahead = 0
}
