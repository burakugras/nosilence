// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Starting or joining the call in a conversation (ADR 0110), from its page or
 * from a ringing card. One call at a time: a voice channel's ends first.
 */
import { requestCallJoin } from '../api/voice'
import { startCall } from './call'
import { applyCallEvent, dropRing } from './conversationCalls'

export async function joinConversationCall(
  conversationId: string,
  name: string,
  join: typeof requestCallJoin = requestCallJoin,
) {
  const startedAt = performance.now()
  dropRing(conversationId)
  const granted = await join(conversationId)
  // Its state at once, ahead of the event that also brings it.
  applyCallEvent('call_state', granted.call)
  startCall({ kind: 'conversation', conversationId, name, join: granted, startedAt })
}
