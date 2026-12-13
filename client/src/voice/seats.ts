// SPDX-License-Identifier: AGPL-3.0-only
/** Seat `i` of `count` around the table, the first at the bottom middle. */
export function seat(i: number, count: number) {
  const angle = ((90 + (i * 360) / count) * Math.PI) / 180
  return {
    left: `${50 + 42 * Math.cos(angle)}%`,
    top: `${50 + 33 * Math.sin(angle)}%`,
  }
}
