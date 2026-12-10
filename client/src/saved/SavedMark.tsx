// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A message the user saved (ADR 0043), marked where it is: a small "Saved"
 * tag by its time, or a filled bookmark beside a grouped message.
 */
import { Icon } from '../ui/Icon'

export function SavedMark({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={compact ? 'saved-mark compact' : 'saved-mark'}
      role="img"
      aria-label="Saved"
      title="You saved this message"
    >
      <Icon name="bookmark" />
      {!compact && <span aria-hidden="true">Saved</span>}
    </span>
  )
}
