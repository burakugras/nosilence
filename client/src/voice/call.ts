// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The user's ongoing call. It belongs to the app, not to a page: opening
 * settings, the account or another community keeps the call going until the
 * user leaves it, joins another channel or signs out.
 */
import { stopWatching } from './screenShare'
import { useSyncExternalStore } from 'react'
import type { Channel } from '../api/communities'
import { shownName } from '../communities/channelName'
import type { VoiceJoin } from '../api/voice'

/** In a community's voice channel. */
export type ChannelCall = {
  kind: 'channel'
  communityId: string
  communityName: string
  channel: Channel
  join: VoiceJoin
  /** performance.now() when the user pressed Join, for the join time. */
  startedAt: number
}

/** In a direct or group conversation's call (ADR 0110). */
export type ConversationCall = {
  kind: 'conversation'
  conversationId: string
  /** The other person's name, or the group's. */
  name: string
  join: VoiceJoin
  startedAt: number
}

export type Call = ChannelCall | ConversationCall

/** The voice channel the call is in, if it is in one. */
export const channelOf = (call: Call | null | undefined) =>
  call?.kind === 'channel' ? call.channel : undefined

/** Where the call is: the channel's name, or the conversation's. */
export const callPlace = (call: Call) =>
  call.kind === 'channel' ? shownName(call.channel.name) : call.name

/** The call's own page in the app. */
export const callPage = (call: Call) =>
  call.kind === 'channel'
    ? `/c/${call.communityId}/${call.channel.id}`
    : `/messages/${call.conversationId}`

/** The conversation the call is in, if it is in one. */
export const conversationOf = (call: Call | null | undefined) =>
  call?.kind === 'conversation' ? call.conversationId : undefined

let call: Call | null = null
const listeners = new Set<() => void>()

function set(next: Call | null) {
  call = next
  listeners.forEach((l) => l())
}

/** Joining another channel ends the current call first. */
// A new call or none: no screen is being watched any more (ADR 0026).
export const startCall = (next: Call) => {
  stopWatching()
  set(next)
}
export const endCall = () => {
  stopWatching()
  set(null)
}

/** The community was renamed: the voice panel shows the new name. */
export function renameCallCommunity(communityId: string, name: string) {
  if (call?.kind === 'channel' && call.communityId === communityId && call.communityName !== name)
    set({ ...call, communityName: name })
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useCall = () => useSyncExternalStore(subscribe, () => call)

/** The call now, outside React. */
export const getCall = () => call

/** Calls `listener` whenever the call starts, changes or ends (interaction sounds). */
export function onCallChange(listener: (call: Call | null) => void) {
  const l = () => listener(call)
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
