// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A call's line in a conversation (ADR 0110): who started it and how long it
 * lasted, or that nobody answered. The server writes it when the call ends.
 */
import type { Message } from '../api/messages'
import { when } from '../communities/when'
import { Icon } from '../ui/Icon'
import { callLineText } from '../voice/callDuration'

export function CallLine({ message, currentUserId }: { message: Message; currentUserId: string }) {
  const call = message.call!
  const text = callLineText(message, currentUserId)
  return (
    <li
      className={
        call.declined ? 'call-line declined' : call.missed ? 'call-line missed' : 'call-line'
      }
    >
      <Icon name="phone" />
      <span>{text}</span>
      <time dateTime={message.inserted_at}>{when(message.inserted_at)}</time>
    </li>
  )
}
