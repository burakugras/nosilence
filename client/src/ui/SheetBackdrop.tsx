// SPDX-License-Identifier: AGPL-3.0-only
import { useEscape } from './useEscape'

/** Behind a sheet while it is open (ADR 0164): a touch on it, or Escape, closes the sheet. */
export function SheetBackdrop({ onClose }: { onClose: () => void }) {
  useEscape(onClose)
  return <div className="sheet-backdrop" onClick={onClose} />
}
