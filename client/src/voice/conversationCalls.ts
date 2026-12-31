// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Calls in direct and group conversations (ADR 0110), live from the user's
 * own topic: which conversations have a call going on and who is in it
 * (`calls`, `call_state`), and the calls ringing for the user (`call_ring`,
 * `call_ring_end`). While one rings, its sound repeats; in the background a
 * system notification says who calls. Do not disturb keeps both quiet: the
 * card still shows.
 */
import { useSyncExternalStore } from 'react'
import type { ConversationCallState } from '../api/voice'
import { onUserEvent } from '../gateway/userLive'
import { t } from '../i18n'
import { setWindowRinging, showNotification } from '../platform'
import { myStatusChoice } from '../presence/myProfile'
import { conversationTitle, conversationsNow } from '../social/conversationsStore'
import { playRepeated, soundAllowed } from '../sounds/sounds'
import { getCall } from './call'
import { onControlsChange } from './callState'

export type ActiveConversationCall = Extract<ConversationCallState, { active: true }>
export type Ring = { conversation_id: string; caller_id: string }

let calls = new Map<string, ActiveConversationCall>()
let rings: Ring[] = []
let me: string | undefined
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

/** How often the ring sound repeats while a call rings. */
export const RING_EVERY_MS = 3_000
/** Repeats laid out at once (ADR 0129): the server ends a ring after 30 s. */
export const RING_TIMES = 12
let ringingNow = false
let stopRing: (() => void) | undefined

/** The signed-in user, for the notification's wording. */
export const setCallsUser = (id: string | undefined) => {
  me = id
}

/** Applies the user topic's call events. */
export function applyCallEvent(event: string, payload: unknown) {
  if (event === 'calls') {
    const all = (payload as { calls: ActiveConversationCall[] }).calls
    calls = new Map(all.map((c) => [c.conversation_id, c]))
    // What rings for the user now, also when they came online (or reloaded)
    // while it rang (ADR 0111); a ring missed meanwhile is over.
    const current = getCall()
    rings = all
      .filter((c) => me && c.ringing.includes(me))
      .filter(
        (c) => current?.kind !== 'conversation' || current.conversationId !== c.conversation_id,
      )
      .map(
        (c) =>
          rings.find((r) => r.conversation_id === c.conversation_id) ?? {
            conversation_id: c.conversation_id,
            caller_id: c.started_by,
          },
      )
  } else if (event === 'call_state') {
    const state = payload as ConversationCallState
    calls = new Map(calls)
    if (state.active) calls.set(state.conversation_id, state)
    else calls.delete(state.conversation_id)
    // Over, or no longer ringing here, though its own event never came (ADR 0201).
    if (!state.active || (me && !state.ringing.includes(me)))
      rings = rings.filter((r) => r.conversation_id !== state.conversation_id)
  } else if (event === 'call_ring') {
    const ring = payload as Ring
    // Already in that call on this device: nothing to answer.
    const current = getCall()
    if (current?.kind === 'conversation' && current.conversationId === ring.conversation_id) return
    rings = [...rings.filter((r) => r.conversation_id !== ring.conversation_id), ring]
    announce(ring)
  } else if (event === 'call_ring_end') {
    const { conversation_id } = payload as { conversation_id: string }
    rings = rings.filter((r) => r.conversation_id !== conversation_id)
  } else return
  ringing()
  changed()
}

onUserEvent(applyCallEvent)

/** The user answered or declined here: the card goes at once. */
export function dropRing(conversationId: string) {
  rings = rings.filter((r) => r.conversation_id !== conversationId)
  ringing()
  changed()
}

const quiet = () => myStatusChoice() === 'dnd'

// While anything rings, the sound repeats and the desktop window asks for
// attention (ADR 0129).
function ringing() {
  const on = rings.length > 0
  if (on && !ringingNow) {
    ringingNow = true
    if (!quiet()) stopRing = playRepeated('ring', RING_EVERY_MS, RING_TIMES)
    const { caller, title } = ringNames(rings[0])
    void setWindowRinging(
      title
        ? t('voice.callsInGroup', { name: caller, group: title })
        : t('voice.isCalling', { name: caller }),
    )
  } else if (!on && ringingNow) {
    ringingNow = false
    stopRing?.()
    stopRing = undefined
    void setWindowRinging(null)
  }
}

// Deafened while it rings: the sound stops (the card stays).
onControlsChange(() => {
  if (stopRing && !soundAllowed('ring')) {
    stopRing()
    stopRing = undefined
  }
})

/** In the background, a system notification says who calls. */
function announce(ring: Ring) {
  if (quiet() || (document.hasFocus() && !document.hidden)) return
  const { caller, title } = ringNames(ring)
  void showNotification(
    t('voice.incomingCall'),
    title
      ? t('voice.callsInGroup', { name: caller, group: title })
      : t('voice.isCalling', { name: caller }),
    () => window.focus(),
  )
}

/** Who calls, and the group's name for a group call (none for a direct one). */
export function ringNames(ring: Ring) {
  const conversation = conversationsNow()?.find((c) => c.id === ring.conversation_id)
  const caller =
    conversation?.members.find((m) => m.id === ring.caller_id)?.display_name ?? t('voice.someone')
  const title =
    conversation?.kind === 'group' && me ? conversationTitle(conversation, me) : undefined
  return { caller, title, conversation }
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** The call going on in a conversation, if any. */
export const useConversationCall = (id: string | undefined) =>
  useSyncExternalStore(subscribe, () => (id ? calls.get(id) : undefined))

/** Conversation id → its call, for the conversation list. */
export const useConversationCalls = () => useSyncExternalStore(subscribe, () => calls)

/** The calls ringing for the user, oldest first. */
export const useRings = () => useSyncExternalStore(subscribe, () => rings)

/** For tests: forget everything. */
export function resetConversationCalls() {
  calls = new Map()
  rings = []
  stopRing?.()
  stopRing = undefined
  ringingNow = false
  changed()
}
