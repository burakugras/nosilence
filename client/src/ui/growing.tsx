// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Long lists of people, drawn a part at a time (ADR 0201): thousands of rows
 * at once made a very large community slow to open and to type in. More rows
 * come before the end of the drawn ones is reached, by wheel or by keys.
 */
import { useState } from 'react'
import { ListEnd } from './ListEnd'

export const STEP = 100

/** How many rows to draw, and what to put after the last of them (null once all are drawn). */
export function useGrowing(count: number) {
  // Without the browser's watcher everything is drawn, as before.
  const [drawn, setDrawn] = useState(typeof IntersectionObserver === 'undefined' ? Infinity : STEP)
  const more = () => setDrawn((n) => n + STEP)
  return { drawn, end: count > drawn ? <ListEnd key={drawn} onNear={more} /> : null }
}
