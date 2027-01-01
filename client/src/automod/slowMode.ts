// SPDX-License-Identifier: AGPL-3.0-only
/** Slow mode (ADR 0053): the seconds a member waits between messages in a channel. */

import { t } from '../i18n'

/** The choices, as the server allows them; 0 is off. */
export const PACES = [0, 5, 10, 30, 60, 300, 900, 3600] as const

/** "5 seconds", "1 minute", "1 hour". */
export function paceLabel(seconds: number) {
  if (seconds >= 3600 && seconds % 3600 === 0)
    return t('automod.paceHours', { count: seconds / 3600 })
  if (seconds >= 60 && seconds % 60 === 0) return t('automod.paceMinutes', { count: seconds / 60 })
  return t('automod.paceSeconds', { count: seconds })
}
