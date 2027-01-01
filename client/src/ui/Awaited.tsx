// SPDX-License-Identifier: AGPL-3.0-only
import { LoadFailed } from './LoadFailed'
import { Skeleton } from './Skeleton'

/**
 * In the place of a list that is not here yet (ADR 0210): its shape while it
 * is on its way, and, once it did not come, that and another try. Never the
 * two at once, and never nothing.
 */
export function Awaited({
  failed,
  again,
  kind,
  rows,
  label,
  className,
}: {
  failed: boolean
  again: () => void
  /** What is on its way looks like this. */
  kind: 'messages' | 'people' | 'cards' | 'lines'
  rows?: number
  label?: string
  className?: 'compact' | 'small'
}) {
  return failed ? (
    <LoadFailed again={again} className={className} />
  ) : (
    <Skeleton kind={kind} rows={rows} label={label} />
  )
}
