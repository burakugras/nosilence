// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A call's line in a conversation (ADR 0110): who started it and how long it
 * lasted, or that nobody answered. The server writes it when the call ends.
 */
import { useTranslation } from 'react-i18next'
import type { Message } from '../api/messages'
import { when } from '../communities/when'
import { Icon } from '../ui/Icon'
import { callDuration } from '../voice/callDuration'

export function CallLine({ message, currentUserId }: { message: Message; currentUserId: string }) {
  const { t } = useTranslation()
  const call = message.call!
  const mine = message.author?.id === currentUserId
  const name = message.author?.display_name ?? t('voice.someone')
  const text = call.missed
    ? mine
      ? t('voice.nobodyAnsweredYourCall')
      : t('voice.missedCallFrom', { name })
    : mine
      ? t('voice.youStartedACall', { duration: callDuration(call.duration_s) })
      : t('voice.startedACall', { name, duration: callDuration(call.duration_s) })
  return (
    <li className={call.missed ? 'call-line missed' : 'call-line'}>
      <Icon name="phone" />
      <span>{text}</span>
      <time dateTime={message.inserted_at}>{when(message.inserted_at)}</time>
    </li>
  )
}
