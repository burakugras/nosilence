// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'

/** How long a call lasted, in words: under a minute, minutes, or hours and minutes. */
export function callDuration(seconds: number) {
  if (seconds < 60) return t('voice.underAMinute')
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return t('voice.minutes', { count: minutes })
  return t('voice.hoursMinutes', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })
}

/**
 * A call's line in words (ADR 0110), for the conversation, Catch up and the
 * notification: who started it and how long, or that it was missed.
 */
export function callLineText(
  message: {
    call?: { duration_s: number; missed: boolean; declined?: boolean } | null
    author: { id: string; display_name: string } | null
  },
  currentUserId: string,
) {
  const call = message.call!
  const mine = message.author?.id === currentUserId
  const name = message.author?.display_name ?? t('voice.someone')
  // Turned down by the user (ADR 0130): not missed, just declined.
  if (call.declined && !mine) return t('voice.youDeclinedTheCall', { name })
  if (call.missed)
    return mine ? t('voice.nobodyAnsweredYourCall') : t('voice.missedCallFrom', { name })
  const duration = callDuration(call.duration_s)
  return mine
    ? t('voice.youStartedACall', { duration })
    : t('voice.startedACall', { name, duration })
}
