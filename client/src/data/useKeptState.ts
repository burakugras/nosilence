// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useState } from 'react'
import { keep, recall } from './memoryCache'

type Next<T> = T | undefined | ((before: T | undefined) => T | undefined)

/**
 * `useState` that remembers (ADR 0100): it starts from what was last shown
 * under `key` (ADR 0080) and keeps every new value, so coming back to a
 * section shows its list at once while the fresh copy loads, instead of a
 * loading shape. A new `key` (another community, another filter) starts from
 * that key's last value; a late answer for the old key is kept under the old
 * key and does not show.
 */
export function useKeptState<T>(key: string): [T | undefined, (next: Next<T>) => void] {
  const [box, setBox] = useState(() => ({ key, value: recall<T>(key) }))
  const value = box.key === key ? box.value : recall<T>(key)
  const set = useCallback(
    (next: Next<T>) =>
      setBox((prev) => {
        const before = prev.key === key ? prev.value : recall<T>(key)
        const value =
          typeof next === 'function' ? (next as (b: T | undefined) => T | undefined)(before) : next
        if (value !== undefined) keep(key, value)
        return { key, value }
      }),
    [key],
  )
  return [value, set]
}
