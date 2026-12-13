// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Seat `i` of `count` round the table, the first at the bottom middle. The
 * table stands low in the room (ADR 0083), under the wall, so the ring is
 * flatter than it is wide and sits below the middle.
 */
export function seat(i: number, count: number) {
  const angle = ((90 + (i * 360) / count) * Math.PI) / 180
  return {
    left: `${50 + 42 * Math.cos(angle)}%`,
    top: `${60 + 26 * Math.sin(angle)}%`,
  }
}
