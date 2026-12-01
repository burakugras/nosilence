// SPDX-License-Identifier: AGPL-3.0-only
/** Timeouts (ADR 0034): reading only until they end. */
import { useEffect, useState } from 'react'
import type { Member } from '../api/communities'
import { formatDateTime } from '../ui/dates'

/** The timeouts on offer, in seconds. */
export const TIMEOUTS = [
  { seconds: 60, label: '60 seconds' },
  { seconds: 300, label: '5 minutes' },
  { seconds: 600, label: '10 minutes' },
  { seconds: 3600, label: '1 hour' },
  { seconds: 86_400, label: '1 day' },
  { seconds: 7 * 86_400, label: '1 week' },
]

/** True while a member's timeout lasts. */
export const isTimedOut = (m: Pick<Member, 'timed_out_until'> | undefined, now = Date.now()) =>
  !!m?.timed_out_until && new Date(m.timed_out_until).getTime() > now

// setTimeout cannot wait longer than about 24.8 days.
const MAX_WAIT = 2 ** 31 - 1

/**
 * The note in place of the message box while the user is timed out, or
 * undefined. It goes by itself when the timeout ends.
 */
export function useTimeoutNote(me: Member | undefined): string | undefined {
  const until = me?.timed_out_until
  const end = until ? new Date(until).getTime() : 0
  // The time it was when the timeout last started or ended.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!end) return
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(Math.max(0, end - Date.now()) + 50, MAX_WAIT),
    )
    return () => window.clearTimeout(timer)
  }, [end])
  if (!until || end <= now) return undefined
  return `You are timed out until ${formatDateTime(until)}. You can still read, but cannot write, react or join voice.`
}
