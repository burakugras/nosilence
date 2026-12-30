// SPDX-License-Identifier: AGPL-3.0-only
import { serverNow } from '../data/clock'
import { t } from '../i18n'
/** Timeouts (ADR 0034): reading only until they end. */
import { useEffect, useState } from 'react'
import type { Member } from '../api/communities'
import { whenAhead } from './when'

/** The timeouts on offer, in seconds. */
export const TIMEOUTS = (['60s', '5m', '10m', '1h', '1d', '1w'] as const).map((id, i) => ({
  seconds: [60, 300, 600, 3600, 86_400, 7 * 86_400][i],
  // A getter: the words follow the language at the time they are shown.
  get label() {
    return t(`communities.timeoutFor_${id}`)
  },
}))

/** True while a member's timeout lasts. */
export const isTimedOut = (m: Pick<Member, 'timed_out_until'> | undefined, now = serverNow()) =>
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
  const [now, setNow] = useState(() => serverNow())
  useEffect(() => {
    if (!end) return
    const timer = window.setTimeout(
      () => setNow(serverNow()),
      Math.min(Math.max(0, end - serverNow()) + 50, MAX_WAIT),
    )
    return () => window.clearTimeout(timer)
  }, [end])
  if (!until || end <= now) return undefined
  return t('communities.youAreTimedOutUntil', { value: whenAhead(until) })
}
