// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Does `what` once for several calls close together: `wait` ms after the last
 * of them, but never later than `atMost` ms after the first, so a steady
 * stream does not put it off for good (ADR 0215).
 */
export function soon(what: () => void, wait: number, atMost: number) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let due = 0
  const cancel = () => {
    clearTimeout(timer)
    timer = undefined
  }
  const call = () => {
    const now = Date.now()
    if (timer === undefined) due = now + atMost
    clearTimeout(timer)
    timer = setTimeout(
      () => {
        timer = undefined
        what()
      },
      Math.max(0, Math.min(wait, due - now)),
    )
  }
  return { call, cancel }
}
