// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../i18n'
/** Forwarding (ADR 0043): where messages are and where a copy says it came from. */
import type { ChannelKind } from '../api/communities'
import type { Forwarded, Message } from '../api/messages'
import { channelPlace } from '../communities/channelName'

/** Where the messages on a screen are, to save and forward them. */
export type MessageSource =
  | { kind: 'channel'; communityId: string; communityName: string; channelKind: ChannelKind }
  | { kind: 'conversation'; group: boolean }

export type ForwardTarget = {
  key: string
  /** "#general", or the conversation's name. */
  name: string
  /** The community's name, "Direct messages" or "Groups". */
  group: string
  /** What its picture is made from: a person, a group, a community (ADR 0197). */
  picture?: { id: string; version?: number | null; color?: string | null }
} & (
  | { kind: 'channel'; communityId: string; channelId: string }
  | { kind: 'conversation'; conversationId: string }
)

export const MAX_TARGETS = 5

/**
 * Where a message on screen comes from, as its forwarded copies tell it: a
 * copy of a copy keeps the first origin. A conversation is not named (its
 * members did not write for the new place).
 */
export function originOf(m: Message, channelName: string, source: MessageSource): Forwarded {
  if (m.forwarded) return m.forwarded
  if (source.kind === 'channel')
    return {
      from: `${channelPlace(channelName, source.channelKind)} · ${source.communityName}`,
      at: m.inserted_at,
      href:
        `/c/${source.communityId}/${m.channel_id}?m=${m.id}` +
        (m.thread_id ? `&t=${m.thread_id}` : ''),
      community: source.communityId,
    }
  return {
    from: source.group ? t('forward.aGroupConversation') : t('forward.aDirectMessage'),
    at: m.inserted_at,
    href: `/messages/${m.channel_id}?m=${m.id}`,
    conversation: m.channel_id,
  }
}
