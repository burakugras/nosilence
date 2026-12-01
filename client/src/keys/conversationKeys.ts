// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Conversations' key events, whichever page is open (ADR 0031): when someone
 * is added, someone left or a member's keys changed, the app loads that
 * conversation's keys again, which also gives the versions this device holds
 * to members who lack them. So a new member of a group does not wait for
 * someone to open the conversation.
 */
import { onUserEvent } from '../gateway/userLive'
import { refreshKeyring } from './groupKeys'

const EVENTS = new Set([
  'conversation_key_changed',
  'conversation_key_rotation_needed',
  'conversation_keys_needed',
  'conversation_keys_shared',
])

/** While signed in. Returns a function that stops it. */
export function followConversationKeys(): () => void {
  return onUserEvent((event, payload) => {
    const id = (payload as { conversation_id?: string } | null)?.conversation_id
    if (EVENTS.has(event) && id)
      void refreshKeyring({ kind: 'conversation', id }).catch(() => undefined)
  })
}
