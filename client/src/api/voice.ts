// SPDX-License-Identifier: AGPL-3.0-only
import { request } from './http'

export type VoiceJoin = {
  token: string
  url: string
  room: string
  identity: string
  /** The community allows sound effects in its calls (ADR 0052). */
  sound_effects?: boolean
}

/**
 * LiveKit token for a channel's voice room. Members only; answers 409 when the
 * channel is full and 503 when voice is unavailable.
 */
export const requestChannelJoin = (channelId: string) =>
  request<VoiceJoin>(`/api/channels/${channelId}/voice-token`, { method: 'POST' })

/** Someone in a conversation's call (ADR 0110), as the server last heard. */
export type CallPerson = {
  id: string
  muted: boolean
  deafened: boolean
  away?: boolean
  screen_sharing: boolean
  watching: string | null
}

/** The call going on in a conversation; `active: false` once it ended. */
export type ConversationCallState =
  | {
      conversation_id: string
      active: true
      started_by: string
      started_at: string
      /** Someone besides the caller was in it. */
      answered: boolean
      /** Rung and not answered yet. */
      ringing: string[]
      people: CallPerson[]
    }
  | { conversation_id: string; active: false }

/**
 * Starts the call in a conversation, ringing the others, or joins the one
 * going on (ADR 0110). Members only; 403 where the user may not write.
 */
export const requestCallJoin = (conversationId: string) =>
  request<VoiceJoin & { started: boolean; call: ConversationCallState }>(
    `/api/conversations/${conversationId}/call`,
    { method: 'POST' },
  )

/** Does not answer: the ringing stops on the user's devices. */
export const declineCall = (conversationId: string) =>
  request<void>(`/api/conversations/${conversationId}/call/decline`, { method: 'POST' })
