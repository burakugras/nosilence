// SPDX-License-Identifier: AGPL-3.0-only
import { useRef, useState } from 'react'

/**
 * A choice saved as it is made. It shows at once and stays until the server
 * has it; after that a new value from the server (another device's) shows.
 * One change at a time, the last choice last: quick clicks cannot land in the
 * wrong order and leave an earlier one (ADR 0081).
 */
export function useLiveChoice<T extends string | null>(
  shown: T,
  save: (value: T) => Promise<unknown>,
) {
  const [pending, setPending] = useState<{ value: T }>()
  const [failed, setFailed] = useState(false)
  const [seen, setSeen] = useState(shown)
  if (seen !== shown) {
    setSeen(shown)
    if (pending && shown === pending.value) setPending(undefined)
  }

  const saving = useRef(false)
  const latest = useRef<T>(shown)
  async function change(next: T) {
    setPending({ value: next })
    setFailed(false)
    latest.current = next
    if (saving.current) return
    saving.current = true
    try {
      let sent: T
      do {
        sent = latest.current
        await save(sent)
      } while (latest.current !== sent)
    } catch {
      setPending(undefined)
      setFailed(true)
    } finally {
      saving.current = false
    }
  }
  return { value: pending ? pending.value : shown, change, failed }
}
