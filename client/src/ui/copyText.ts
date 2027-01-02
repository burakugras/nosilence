// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
import { toast } from './toasts'

/**
 * Puts `text` on the clipboard: true once it is there. The browser may refuse,
 * or have no clipboard to write to; then it is said, for the person would
 * paste something older and not know it (ADR 0216).
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    toast(t('ui.couldNotCopy'), 'error')
    return false
  }
}
